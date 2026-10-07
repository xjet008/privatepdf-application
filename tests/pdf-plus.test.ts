import test from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument, PDFName, PDFDict, StandardFonts, degrees } from 'pdf-lib';
import { executeEngine } from '../lib/platform/dispatch';
import { toolById } from '../lib/platform/registry';
import { settingsFor, encode, type Settings, type EngineInput } from '../lib/platform/types';
import { bookletOrder, pageFrame, visualRectangle } from '../lib/engines/pdf-layout';
import { safeLink } from '../lib/engines/pdf-annotations';
import { readFormFields } from '../lib/platform/pdf-edit-model';
import { presetSteps, workflowPresets } from '../lib/platform/workflow-presets';
const ctx = { progress: () => {} };
async function fixture(count = 3) {
  const d = await PDFDocument.create(),
    f = await d.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < count; i++) {
    const p = d.addPage([300 + i * 10, 400]);
    p.drawText(`Page ${i + 1}`, { x: 30, y: 300, font: f });
  }
  return { name: 'sample.pdf', mime: 'application/pdf', bytes: await d.save() };
}
async function run(id: string, inputs: EngineInput[], options: Settings = {}) {
  return executeEngine(id, inputs, { ...settingsFor(toolById(id)!), ...options }, ctx);
}
test('blank generator and insertions produce requested dimensions and reject fractional counts', async () => {
  const [blank] = await run('pdf-blank', [], { count: 3, paper: 'Letter', landscape: true });
  const d = await PDFDocument.load(blank.bytes);
  assert.equal(d.getPageCount(), 3);
  assert.deepEqual(d.getPage(0).getSize(), { width: 792, height: 612 });
  await assert.rejects(run('pdf-blank', [], { count: 1.5 }), /whole/);
  const [inserted] = await run('pdf-insert-blank', [await fixture()], { after: 1, count: 2 });
  const p = await PDFDocument.load(inserted.bytes);
  assert.equal(p.getPageCount(), 5);
  assert.equal(p.getPage(3).getWidth(), 310);
  await assert.rejects(run('pdf-insert-blank', [await fixture()], { after: 4 }), /last page/);
});
test('visible rectangles respect crop origins and all quarter-turn rotations', async () => {
  const d = await PDFDocument.create(),
    p = d.addPage([500, 600]);
  p.setCropBox(20, 30, 300, 400);
  for (const rotation of [0, 90, 180, 270]) {
    p.setRotation(degrees(rotation));
    const f = pageFrame(p);
    assert.equal(f.width, rotation % 180 ? 400 : 300);
    const b = visualRectangle(p, 10, 20, 50, 60);
    assert.equal(b.width, rotation % 180 ? 60 : 50);
    assert.equal(b.height, rotation % 180 ? 50 : 60);
    assert.ok(b.x >= 20 && b.y >= 30);
  }
  assert.throws(() => visualRectangle(p, 0, 0, 1000, 20), /fit inside/);
});
test('crop hides margins without deleting page content, and organization preserves source page identity', async () => {
  const source = await fixture();
  const [cropped] = await run('pdf-crop', [source], {
    left: 10,
    top: 20,
    right: 30,
    bottom: 40,
    pages: '2',
  });
  const c = await PDFDocument.load(cropped.bytes);
  assert.deepEqual(c.getPage(1).getCropBox(), { x: 10, y: 40, width: 270, height: 340 });
  assert.ok(c.getPage(1).node.Contents());
  assert.equal(c.getPage(0).getCropBox().width, 300);
  const [out] = await run('pdf-organize', [source], {
    layout: JSON.stringify([
      { page: 3, rotation: 90 },
      { page: 1, rotation: 0 },
      { page: 3, rotation: 180 },
    ]),
  });
  const o = await PDFDocument.load(out.bytes);
  assert.deepEqual(
    o.getPages().map((p) => [p.getWidth(), p.getRotation().angle]),
    [
      [320, 90],
      [300, 0],
      [320, 180],
    ],
  );
  await assert.rejects(
    run('pdf-organize', [source], { layout: '[{"page":7,"rotation":0}]' }),
    /page/i,
  );
  await assert.rejects(run('pdf-organize', [source, source]), /exactly one/);
});
test('N-up and booklet produce real imposed sheets, with padding and rotated source pages', async () => {
  assert.deepEqual(bookletOrder(8), [
    [7, 0],
    [1, 6],
    [5, 2],
    [3, 4],
  ]);
  assert.deepEqual(bookletOrder(5), [
    [null, 0],
    [1, null],
    [null, 2],
    [3, 4],
  ]);
  const source = await fixture(5),
    d = await PDFDocument.load(source.bytes);
  d.getPage(0).setRotation(degrees(90));
  source.bytes = await d.save();
  for (const [id, count] of [
    ['pdf-nup', 2],
    ['pdf-booklet', 4],
  ] as const) {
    const [out] = await run(id, [source]);
    const doc = await PDFDocument.load(out.bytes);
    assert.equal(doc.getPageCount(), count);
    assert.ok(
      doc.getPage(0).node.Resources()!.lookup(PDFName.of('XObject'), PDFDict).keys().length > 0,
    );
    assert.ok(doc.getPage(0).getWidth() > doc.getPage(0).getHeight());
  }
});
test('web link annotations round-trip and removal preserves interactive form widgets', async () => {
  const source = await fixture();
  const [linked] = await run('pdf-add-links', [source], {
    url: 'https://example.com/a?b=c',
    pages: '2',
  });
  const [report] = await run('pdf-extract-links', [linked]);
  const data = JSON.parse(new TextDecoder().decode(report.bytes));
  assert.equal(data.count, 1);
  assert.equal(data.links[0].page, 2);
  assert.equal(data.links[0].url, 'https://example.com/a?b=c');
  const d = await PDFDocument.load(linked.bytes);
  d.getForm()
    .createTextField('Existing')
    .addToPage(d.getPage(1), { x: 20, y: 20, width: 100, height: 20 });
  const [clean] = await run('pdf-remove-annotations', [{ ...source, bytes: await d.save() }]);
  const c = await PDFDocument.load(clean.bytes);
  assert.equal(c.getForm().getFields().length, 1);
  assert.equal(c.getPage(1).node.Annots()!.size(), 1);
  for (const url of ['javascript:alert(1)', 'file:///a', '/relative'])
    assert.throws(() => safeLink(url));
});
const fields = [
  {
    name: 'Name',
    type: 'text',
    page: 1,
    left: 36,
    top: 36,
    width: 200,
    height: 28,
    value: 'Jane',
    options: '',
    required: true,
  },
  {
    name: 'Agree',
    type: 'checkbox',
    page: 1,
    left: 36,
    top: 90,
    width: 20,
    height: 20,
    value: 'true',
    options: '',
    required: false,
  },
  {
    name: 'Plan',
    type: 'dropdown',
    page: 1,
    left: 36,
    top: 140,
    width: 180,
    height: 28,
    value: 'Business',
    options: 'Personal\nBusiness',
    required: true,
  },
];
test('form designer creates real typed interactive fields with values and required flags', async () => {
  const [out] = await run('pdf-create-form', [await fixture()], { fields: JSON.stringify(fields) });
  const d = await PDFDocument.load(out.bytes),
    f = d.getForm();
  assert.equal(f.getFields().length, 3);
  assert.equal(f.getTextField('Name').getText(), 'Jane');
  assert.ok(f.getTextField('Name').isRequired());
  assert.ok(f.getCheckBox('Agree').isChecked());
  assert.deepEqual(f.getDropdown('Plan').getSelected(), ['Business']);
  await assert.rejects(
    run('pdf-create-form', [out], { fields: JSON.stringify(fields) }),
    /already exists/,
  );
  assert.throws(
    () => readFormFields(JSON.stringify([fields[0], { ...fields[0], name: ' Name ' }])),
    /unique/i,
  );
  const src = await fixture(),
    r = await PDFDocument.load(src.bytes);
  r.getPage(0).setRotation(degrees(90));
  await assert.rejects(
    run('pdf-create-form', [{ ...src, bytes: await r.save() }], { fields: JSON.stringify(fields) }),
    /upright/,
  );
});
test('annotations retain originals and reject overflowing areas and unsupported scripts', async () => {
  for (const id of ['pdf-add-text', 'pdf-header-footer', 'pdf-stamp', 'pdf-highlight']) {
    const [out] = await run(id, [await fixture()]);
    assert.equal((await PDFDocument.load(out.bytes)).getPageCount(), 3);
    assert.ok(out.bytes.length > 0);
  }
  await assert.rejects(run('pdf-add-text', [await fixture()], { text: '你好' }), /Latin/);
  await assert.rejects(run('pdf-highlight', [await fixture()], { width: 1000 }), /fit inside/);
});
test('Markdown, JSON and CSV reports paginate real PDF content and reject oversized input', async () => {
  for (const [id, text, mime, name] of [
    [
      'markdown-pdf',
      '# Report\n\n**Hello** *world*\n- Item\n```\n\tcode\n```',
      'text/markdown',
      'report.md',
    ],
    ['json-pdf', '{"customer":"Jane","count":2}', 'application/json', 'data.json'],
    ['csv-pdf', 'Name,Amount\nJane,42\n"Long, name",=1+1', 'text/csv', 'data.csv'],
  ] as const) {
    const [out] = await run(id, [{ name, mime, bytes: encode(text) }]);
    const d = await PDFDocument.load(out.bytes);
    assert.ok(d.getPageCount() >= 1);
    assert.ok(d.getPage(0).node.Contents());
  }
  const csv =
    'Name,Amount\n' + Array.from({ length: 160 }, (_, i) => `Customer ${i},${i}`).join('\n');
  const [out] = await run('csv-pdf', [{ name: 'large.csv', mime: 'text/csv', bytes: encode(csv) }]);
  assert.ok((await PDFDocument.load(out.bytes)).getPageCount() > 3);
  await assert.rejects(
    run('json-pdf', [{ name: 'bad.json', mime: 'application/json', bytes: encode('{') }]),
    /JSON|Unexpected|property/i,
  );
  await assert.rejects(
    run('markdown-pdf', [
      { name: 'huge.md', mime: 'text/markdown', bytes: new Uint8Array(1048577).fill(65) },
    ]),
    /1 MB/,
  );
});
test('every workflow preset resolves actual pipeline tools and the CSV preset produces a PDF', async () => {
  for (const p of workflowPresets) assert.equal(presetSteps(p.id).length, p.steps.length);
  let current: EngineInput[] = [
    {
      name: 'records.csv',
      mime: 'text/csv',
      bytes: encode('Name,Amount\n Jane , 42 \n Jane , 42 \n'),
    },
  ];
  for (const s of presetSteps('csv-report'))
    current = await executeEngine(s.toolId, current, s.settings, ctx);
  assert.equal(current[0].mime, 'application/pdf');
  assert.equal((await PDFDocument.load(current[0].bytes)).getPageCount(), 1);
});
