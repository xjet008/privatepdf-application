import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument, PDFName, degrees } from 'pdf-lib';
import JSZip from 'jszip';
import {
  defaults,
  parsePages,
  processPdf,
  createTextPdf,
  invoiceTotals,
  createInvoice,
  inspectForms,
  zipResults,
  type Options,
} from '../lib/pdf-engine';
const config = (patch: Partial<Options> = {}): Options => ({ ...defaults, ...patch });
async function fixture(count = 3) {
  const pdf = await PDFDocument.create();
  for (let i = 0; i < count; i++) pdf.addPage([300 + i * 10, 500]).drawText(`Page ${i + 1}`);
  pdf.setTitle('Original title');
  pdf.setAuthor('Private author');
  return { name: 'source.pdf', bytes: await pdf.save() };
}
test('page selection validates bounds and preserves deliberate duplicates only for reorder', () => {
  assert.deepEqual(parsePages('1, 3-4, 3', 4), [0, 2, 3]);
  assert.deepEqual(parsePages('3, 1-2, 3', 3, true), [2, 0, 1, 2]);
  assert.deepEqual(parsePages('', 2), [0, 1]);
  for (const invalid of ['0', '-1', '5', '3-1', '1,,2', 'NaN', '1.5', '1-99', '1e2'])
    assert.throws(() => parsePages(invalid, 4));
});
test('merge respects source order and does not mutate inputs', async () => {
  const a = await fixture(2),
    b = await fixture(1),
    original = a.bytes.slice();
  const [result] = await processPdf('merge', [b, a], config());
  const out = await PDFDocument.load(result.bytes);
  assert.equal(out.getPageCount(), 3);
  assert.equal(out.getPage(2).getWidth(), 310);
  assert.deepEqual(a.bytes, original);
  await assert.rejects(processPdf('merge', [a], config()), /at least two/);
});
test('split preserves page count and rejects invalid chunk sizes', async () => {
  const f = await fixture(5);
  const results = await processPdf('split', [f], config({ chunk: 2 }));
  assert.deepEqual(
    await Promise.all(results.map(async (r) => (await PDFDocument.load(r.bytes)).getPageCount())),
    [2, 2, 1],
  );
  for (const chunk of [0, -1, 1.2, NaN])
    await assert.rejects(processPdf('split', [f], config({ chunk })), /positive whole/);
});
test('extract and reorder preserve selected pages and duplicates', async () => {
  const f = await fixture();
  const [extracted] = await processPdf('extract', [f], config({ pages: '2-3' }));
  const extractedDoc = await PDFDocument.load(extracted.bytes);
  assert.equal(extractedDoc.getPage(0).getWidth(), 310);
  const [ordered] = await processPdf('reorder', [f], config({ pages: '3,1,3' }));
  const doc = await PDFDocument.load(ordered.bytes);
  assert.deepEqual(
    doc.getPages().map((p) => p.getWidth()),
    [320, 300, 320],
  );
});
test('remove rejects blank selection and deleting every page', async () => {
  const f = await fixture();
  await assert.rejects(processPdf('remove', [f], config()), /Enter the pages/);
  await assert.rejects(processPdf('remove', [f], config({ pages: '1-3' })), /at least one/);
  const [result] = await processPdf('remove', [f], config({ pages: '2' }));
  assert.equal((await PDFDocument.load(result.bytes)).getPageCount(), 2);
});
test('rotation is additive and affects selected pages only', async () => {
  const f = await fixture(),
    pdf = await PDFDocument.load(f.bytes);
  pdf.getPage(0).setRotation(degrees(270));
  f.bytes = await pdf.save();
  const [result] = await processPdf('rotate', [f], config({ pages: '1', angle: 90 }));
  assert.deepEqual(
    (await PDFDocument.load(result.bytes)).getPages().map((p) => p.getRotation().angle),
    [0, 0, 0],
  );
  await assert.rejects(processPdf('rotate', [f], config({ angle: 45 })), /Choose 90/);
});
test('optimization never returns a larger file', async () => {
  const f = await fixture();
  const [result] = await processPdf('compress', [f], config());
  assert.ok(result.bytes.length <= f.bytes.length);
  assert.equal((await PDFDocument.load(result.bytes)).getPageCount(), 3);
});
test('batch rotation produces independent files', async () => {
  const results = await processPdf('rotate', [await fixture(2), await fixture(1)], config());
  assert.equal(results.length, 2);
  for (const result of results)
    assert.equal((await PDFDocument.load(result.bytes)).getPage(0).getRotation().angle, 90);
});
test('metadata clear removes Info and XMP without introducing new metadata', async () => {
  const f = await fixture();
  const pdf = await PDFDocument.load(f.bytes);
  const stream = pdf.context.flateStream('<metadata>secret</metadata>', {
    Type: 'Metadata',
    Subtype: 'XML',
  });
  pdf.catalog.set(PDFName.of('Metadata'), pdf.context.register(stream));
  f.bytes = await pdf.save();
  const [result] = await processPdf('metadata', [f], config({ clearMetadata: true }));
  const out = await PDFDocument.load(result.bytes, { updateMetadata: false });
  assert.equal(out.getTitle(), undefined);
  assert.equal(out.getAuthor(), undefined);
  assert.equal(out.catalog.has(PDFName.of('Metadata')), false);
});
test('metadata edit updates configured fields', async () => {
  const [result] = await processPdf(
    'metadata',
    [await fixture()],
    config({ title: 'Report', author: 'Company', subject: 'Audit' }),
  );
  const out = await PDFDocument.load(result.bytes);
  assert.equal(out.getTitle(), 'Report');
  assert.equal(out.getAuthor(), 'Company');
  assert.equal(out.getSubject(), 'Audit');
});
test('form inspection, completion, and flattening retain entered values', async () => {
  const pdf = await PDFDocument.create(),
    page = pdf.addPage(),
    form = pdf.getForm();
  form.createTextField('Name').addToPage(page);
  form.createCheckBox('Agreed').addToPage(page);
  const file = { name: 'form.pdf', bytes: await pdf.save() };
  assert.deepEqual((await inspectForms(file.bytes)).map((f) => f.kind).sort(), [
    'checkbox',
    'text',
  ]);
  const [filled] = await processPdf(
    'forms',
    [file],
    config({ fields: { Name: 'Alice', Agreed: true } }),
  );
  const completed = (await PDFDocument.load(filled.bytes)).getForm();
  assert.equal(completed.getTextField('Name').getText(), 'Alice');
  assert.equal(completed.getCheckBox('Agreed').isChecked(), true);
  const [flattened] = await processPdf('flatten', [{ ...file, bytes: filled.bytes }], config());
  assert.equal((await PDFDocument.load(flattened.bytes)).getForm().getFields().length, 0);
});
test('signature rejects missing image and invalid positions', async () => {
  const f = await fixture();
  await assert.rejects(processPdf('sign', [f], config()), /signature image/);
  const signature = new Uint8Array(
    Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==',
      'base64',
    ),
  );
  await assert.rejects(
    processPdf('sign', [f], config({ signature, signaturePage: 99 })),
    /Choose a signature page/,
  );
  await assert.rejects(
    processPdf('sign', [f], config({ signature, signatureX: 999 })),
    /fit inside/,
  );
  const [signed] = await processPdf('sign', [f], config({ signature }));
  assert.equal((await PDFDocument.load(signed.bytes)).getPageCount(), 3);
});
test('page resizing produces correct Letter dimensions for rotated originals', async () => {
  const f = await fixture(),
    doc = await PDFDocument.load(f.bytes);
  doc.getPage(0).setRotation(degrees(90));
  f.bytes = await doc.save();
  const [result] = await processPdf('resize', [f], config({ pageSize: 'Letter' }));
  assert.deepEqual(
    (await PDFDocument.load(result.bytes)).getPages().map((p) => p.getSize()),
    Array(3).fill({ width: 612, height: 792 }),
  );
});
test('document report contains independently checked hash and sizes', async () => {
  const f = await fixture();
  const [result] = await processPdf('info', [f], config());
  const report = JSON.parse(new TextDecoder().decode(result.bytes));
  const { createHash } = await import('node:crypto');
  assert.equal(report.sha256, createHash('sha256').update(f.bytes).digest('hex'));
  assert.equal(report.pages, 3);
  assert.equal(report.title, 'Original title');
});
test('long text paginates and unsupported characters fail clearly', async () => {
  const doc = await createTextPdf('Line of text\n'.repeat(200));
  assert.ok(doc.getPageCount() > 3);
  await assert.rejects(createTextPdf('مرحبا'), /Latin/);
  await assert.rejects(createTextPdf(''), /Enter some text/);
});
test('invoice arithmetic rounds each line in cents and validates input', async () => {
  assert.deepEqual(
    invoiceTotals(
      [
        { description: 'A', quantity: 3, price: 0.1 },
        { description: 'B', quantity: 1, price: 19.99 },
      ],
      10,
    ),
    { subtotal: 20.29, tax: 2.03, total: 22.32 },
  );
  assert.throws(() => invoiceTotals([{ description: 'A', quantity: -1, price: 4 }], 0));
  assert.throws(() => invoiceTotals([], 0));
  assert.throws(() => invoiceTotals(defaults.items, NaN));
  const doc = await createInvoice(
    config({
      business: 'Studio',
      customer: 'Client',
      items: Array.from({ length: 60 }, () => ({
        description: 'Consulting',
        quantity: 1,
        price: 50,
      })),
    }),
  );
  assert.ok(doc.getPageCount() > 2);
  assert.equal(doc.getTitle(), 'Invoice INV-001');
});
test('ZIP bundle keeps duplicate output names without overwriting', async () => {
  const results = [
    { name: 'file.txt', bytes: new TextEncoder().encode('one'), mime: 'text/plain' },
    { name: 'file.txt', bytes: new TextEncoder().encode('two'), mime: 'text/plain' },
  ];
  const zipped = await zipResults(results);
  const zip = await JSZip.loadAsync(zipped.bytes);
  assert.equal(Object.keys(zip.files).length, 2);
  assert.equal(await zip.file('002_file.txt')!.async('string'), 'two');
});
test('watermark and numbering validation prevents silent invalid output', async () => {
  const f = await fixture();
  await assert.rejects(processPdf('watermark', [f], config({ text: '' })), /watermark text/);
  await assert.rejects(processPdf('bates', [f], config({ padding: 99 })), /padding/);
  for (const id of ['watermark', 'numbers', 'bates'] as const)
    assert.equal(
      (await PDFDocument.load((await processPdf(id, [f], config()))[0].bytes)).getPageCount(),
      3,
    );
});
