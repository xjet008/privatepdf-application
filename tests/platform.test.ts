import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { PDFDocument } from 'pdf-lib';
import { parseCSV, serializeCSV, processData } from '../lib/engines/data';
import { processFiles, boundedZip } from '../lib/engines/file';
import { detectType } from '../lib/engines/detection';
import { inspectMetadata, cleanMetadata } from '../lib/engines/metadata';
import { encodeWav } from '../lib/engines/media';
import { executeEngine } from '../lib/platform/dispatch';
import { productionTools } from '../lib/platform/registry';
import { encode, settingsFor } from '../lib/platform/types';
const ctx = { progress: () => {} };
const input = (text: string, name = 'sample.txt') => [{ name, bytes: encode(text) }];
const decode = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
test('registry has unique complete definitions and computed counts', () => {
  assert.equal(new Set(productionTools.map((t) => t.id)).size, productionTools.length);
  for (const t of productionTools) {
    assert.equal(t.status, 'Production');
    assert.ok(
      t.name && t.engine && (t.inputTypes.length || t.noInputRequired) && t.outputTypes.length,
    );
    assert.equal(new Set(t.optionsSchema.map((o) => o.key)).size, t.optionsSchema.length);
    assert.ok(settingsFor(t));
  }
});
test('CSV parses quoted newlines, BOM, escaped quotes and trailing cells', () => {
  assert.deepEqual(parseCSV('\uFEFFa,b\r\n"one\ntwo","a""b"\r\n,.'), [
    ['a', 'b'],
    ['one\ntwo', 'a"b'],
    ['', '.'],
  ]);
  assert.deepEqual(parseCSV('""'), [['']]);
  assert.throws(() => parseCSV('"unfinished'), /Unclosed/);
  assert.throws(() => parseCSV('"a"oops'), /Malformed/);
});
test('CSV escaping prevents spreadsheet formulas while preserving round trips when requested', () => {
  const rows = [['a', 'line\n"quoted"', '=SUM(A1)', '@x', '-4']];
  assert.deepEqual(parseCSV(serializeCSV(rows, ',', false)), rows);
  assert.equal(parseCSV(serializeCSV(rows))[0][2], "'=SUM(A1)");
});
const cases: [string, string, Record<string, string | number | boolean>, string][] = [
  ['clean', 'a  \r\n\r\n\r\nb', {}, 'a\n\nb'],
  ['case', 'Hello world', { mode: 'upper' }, 'HELLO WORLD'],
  ['case', 'HELLO WORLD', { mode: 'lower' }, 'hello world'],
  ['case', 'hELLO wORLD', { mode: 'title' }, 'Hello World'],
  ['sort', '20\n3\n1', { numeric: true }, '1\n3\n20'],
  ['sort', 'a\nb', { descending: true }, 'b\na'],
  ['deduplicate', 'A\na\nb', { ignoreCase: true }, 'A\nb'],
  ['replace', 'a$ a$', { find: 'a$', replacement: 'b$' }, 'b$ b$'],
  ['json-format', '{"b":1}', {}, '{\n  "b": 1\n}'],
  ['json-minify', '{ "b": 1 }', {}, '{"b":1}'],
  ['base64-decode', 'aGVsbG8=', {}, 'hello'],
  ['csv-clean', 'a,b\r\n x , y \r\n,', {}, 'a,b\r\nx,y'],
  ['csv-deduplicate', 'a,b\nx,y\nx,y', {}, 'a,b\r\nx,y'],
  ['csv-sort', 'a,b\n2,x\n1,y', { column: 'a', numeric: true }, 'a,b\r\n1,y\r\n2,x'],
  ['csv-transpose', 'a,b\n1,2', {}, 'a,1\r\nb,2'],
];
for (const [op, source, settings, expected] of cases)
  test(`data engine ${op} ${JSON.stringify(settings)}`, async () => {
    const [out] = await processData(op, input(source), settings, ctx);
    assert.equal(decode(out.bytes), expected);
  });
test('text statistics count Unicode code points', async () => {
  const [out] = await processData('stats', input('🙂 café\nline'), {}, ctx);
  const value = JSON.parse(decode(out.bytes));
  assert.equal(value.characters, 11);
  assert.equal(value.words, 3);
  assert.equal(value.lines, 2);
});
test('JSON CSV conversion handles hostile property names without prototypes', async () => {
  const [out] = await processData('csv-json', input('__proto__,value\nuser,42'), {}, ctx);
  const value = JSON.parse(decode(out.bytes));
  assert.equal(value[0].__proto__, 'user');
  const [csv] = await processData('json-csv', input('[{"name":"=2+2","data":{"a":1}}]'), {}, ctx);
  assert.ok(decode(csv.bytes).includes("'=2+2"));
});
test('CSV merging checks schema and UTF-8 errors are surfaced', async () => {
  const out = await processData('csv-merge', [...input('a,b\n1,2'), ...input('a,b\n3,4')], {}, ctx);
  assert.equal(decode(out[0].bytes), 'a,b\r\n1,2\r\n3,4');
  await assert.rejects(
    processData('csv-merge', [...input('a,b\n1,2'), ...input('c,b\n3,4')], {}, ctx),
    /headers/,
  );
  await assert.rejects(processData('replace', input('hi'), {}, ctx), /Enter/);
  await assert.rejects(processData('csv-json', input('a,a\n1,2'), {}, ctx), /unique/);
  await assert.rejects(processData('base64-decode', input('!!'), {}, ctx), /Base64/);
});
test('SHA checksums and verification use known vectors', async () => {
  const [out] = await processFiles('hash', input('abc'), { algorithm: 'SHA-256' }, ctx);
  const checksum = JSON.parse(decode(out.bytes)).checksum;
  assert.equal(checksum, 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  const [verified] = await processFiles(
    'verify',
    input('abc'),
    { algorithm: 'SHA-256', expected: checksum.toUpperCase() },
    ctx,
  );
  assert.equal(JSON.parse(decode(verified.bytes)).matches, true);
  await assert.rejects(
    processFiles('verify', input('abc'), { expected: 'bad' }, ctx),
    /hexadecimal/,
  );
});
test('duplicate report and batch rename preserve content without deleting files', async () => {
  const files = [
    ...input('a', 'first.txt'),
    ...input('a', 'other.txt'),
    ...input('b', 'third.txt'),
  ];
  const [out] = await processFiles('duplicates', files, {}, ctx);
  assert.equal(JSON.parse(decode(out.bytes)).groups[0].files.length, 2);
  const renamed = await processFiles('rename', files, { pattern: '{name}-{n}', start: 2 }, ctx);
  assert.equal(renamed[1].name, 'other-3.txt');
  assert.equal(decode(renamed[1].bytes), 'a');
});
test('ZIP export/extraction round trips files and blocks traversal/expansion', async () => {
  const [out] = await processFiles('zip', input('hello', 'same.txt'), {}, ctx);
  const files = await processFiles('unzip', [out], {}, ctx);
  assert.equal(decode(files[0].bytes), 'hello');
  const [report] = await processFiles('zip-inspect', [out], {}, ctx);
  assert.equal(JSON.parse(decode(report.bytes))[0].size, 5);
  const unsafe = new JSZip();
  unsafe.file('../private.txt', 'x');
  await assert.rejects(boundedZip(await unsafe.generateAsync({ type: 'uint8array' })), /Unsafe/);
  const bomb = new JSZip();
  bomb.file('huge.txt', '0'.repeat(500000));
  await assert.rejects(
    boundedZip(await bomb.generateAsync({ type: 'uint8array', compression: 'DEFLATE' })),
    /expansion/,
  );
});
test('Base64 file encoding round trips binary', async () => {
  const [out] = await processFiles(
    'base64',
    [{ name: 'file.bin', bytes: new Uint8Array([0, 255, 22]) }],
    {},
    ctx,
  );
  assert.equal(decode(out.bytes), 'AP8W');
});
const png = Uint8Array.from(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==',
    'base64',
  ),
);
test('signature detection ignores a misleading extension and detects container types', () => {
  assert.equal(detectType(png, 'wrong.jpg'), 'image/png');
  assert.equal(detectType(encode('%PDF-1.7'), 'wrong.txt'), 'application/pdf');
  assert.equal(detectType(encode('RIFF0000WEBP'), 'x.bin'), 'image/webp');
  assert.equal(detectType(encode('fLaC'), 'x.bin'), 'audio/flac');
});
test('PNG metadata cleanup retains image chunks and removes textual tags', () => {
  const chunk = new Uint8Array(12 + 7);
  new DataView(chunk.buffer).setUint32(0, 7);
  chunk.set(encode('tEXt'), 4);
  chunk.set(encode('GPS\0abc'), 8);
  const tagged = new Uint8Array(png.length + chunk.length);
  tagged.set(png.subarray(0, 33));
  tagged.set(chunk, 33);
  tagged.set(png.subarray(33), 33 + chunk.length);
  assert.equal((inspectMetadata(tagged, 'x.png').metadata as unknown[]).length, 1);
  assert.deepEqual(cleanMetadata(tagged, 'x.png'), png);
  assert.equal(inspectMetadata(png, 'x.png').width, 1);
  assert.throws(() => cleanMetadata(encode('hello'), 'file.txt'), /supports/);
  assert.throws(() => inspectMetadata(png.slice(0, 20), 'x.png'), /PNG/);
});
test('WAV export creates valid interleaved PCM samples with clipping', () => {
  const bytes = encodeWav([new Float32Array([-1, 0, 1, 2])], 8000);
  const view = new DataView(bytes.buffer);
  assert.equal(decode(bytes.subarray(0, 4)), 'RIFF');
  assert.equal(view.getUint32(24, true), 8000);
  assert.equal(view.getUint16(22, true), 1);
  assert.equal(view.getInt16(44, true), -32768);
  assert.equal(view.getInt16(48, true), 32767);
  assert.equal(bytes.length, 52);
});
test('new PDF page operations preserve actual page order', async () => {
  const a = await PDFDocument.create();
  a.addPage([100, 200]);
  a.addPage([300, 400]);
  const b = await PDFDocument.create();
  b.addPage([500, 600]);
  const inputs = [
    { name: 'a.pdf', bytes: await a.save() },
    { name: 'b.pdf', bytes: await b.save() },
  ];
  const [reversed] = await executeEngine('reverse-pdf', inputs.slice(0, 1), {}, ctx);
  assert.equal((await PDFDocument.load(reversed.bytes)).getPage(0).getWidth(), 300);
  const [interleaved] = await executeEngine('interleave-pdf', inputs, {}, ctx);
  assert.deepEqual(
    (await PDFDocument.load(interleaved.bytes)).getPages().map((p) => p.getWidth()),
    [100, 500, 300],
  );
});
test('dispatch rejects signature mismatches and cancelled jobs', async () => {
  await assert.rejects(
    executeEngine('reverse-pdf', input('not a PDF', 'x.pdf'), {}, ctx),
    /incompatible/,
  );
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    processData('clean', input('x'), {}, { ...ctx, signal: controller.signal }),
    /cancelled/,
  );
});
