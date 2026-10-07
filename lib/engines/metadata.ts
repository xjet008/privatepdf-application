import { detectType } from './detection';
import {
  encode,
  outputName,
  type EngineInput,
  type EngineOutput,
  type Settings,
  type EngineContext,
  checkCancelled,
} from '../platform/types';
const ascii = (b: Uint8Array) => new TextDecoder().decode(b);
const concat = (parts: Uint8Array[]) => {
  const result = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  for (const p of parts) {
    result.set(p, offset);
    offset += p.length;
  }
  return result;
};
function exif(b: Uint8Array): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  try {
    const start = ascii(b.subarray(0, 6)) === 'Exif\0\0' ? 6 : 0;
    const view = new DataView(b.buffer, b.byteOffset + start, b.length - start);
    const little = view.getUint16(0) === 0x4949;
    if (view.getUint16(2, little) !== 42) return result;
    const visited = new Set<number>();
    const parse = (offset: number, group = 'camera') => {
      if (visited.has(offset) || visited.size > 8 || offset < 8 || offset + 2 > view.byteLength)
        return;
      visited.add(offset);
      const count = view.getUint16(offset, little);
      if (count > 256 || offset + 2 + count * 12 > view.byteLength) return;
      for (let i = 0; i < count; i++) {
        const at = offset + 2 + i * 12,
          tag = view.getUint16(at, little),
          type = view.getUint16(at + 2, little),
          length = view.getUint32(at + 4, little);
        if (length > 8192) continue;
        const unit = (
          { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 } as Record<number, number>
        )[type];
        if (!unit) continue;
        const pos = length * unit <= 4 ? at + 8 : view.getUint32(at + 8, little);
        if (pos + length * unit > view.byteLength) continue;
        const values = Array.from({ length }, (_, j) => {
          const p = pos + j * unit;
          return type === 3
            ? view.getUint16(p, little)
            : type === 4
              ? view.getUint32(p, little)
              : type === 5 || type === 10
                ? (type === 10 ? view.getInt32(p, little) : view.getUint32(p, little)) /
                  (type === 10 ? view.getInt32(p + 4, little) : view.getUint32(p + 4, little))
                : view.getUint8(p);
        });
        const value =
          type === 2
            ? ascii(new Uint8Array(view.buffer, view.byteOffset + pos, length)).replace(/\0+$/, '')
            : values.length === 1
              ? values[0]
              : values;
        if (tag === 0x8769 || tag === 0x8825) {
          parse(Number(value), tag === 0x8825 ? 'location' : 'camera');
          continue;
        }
        const names: Record<number, string> = {
          0x010f: 'manufacturer',
          0x0110: 'model',
          0x0112: 'orientation',
          0x0131: 'software',
          0x0132: 'modified',
          0x013b: 'artist',
          0x8298: 'copyright',
          0x829a: 'exposure',
          0x829d: 'aperture',
          0x8827: 'ISO',
          0x9003: 'captured',
          0x920a: 'focalLength',
          0xa431: 'serialNumber',
          0xa434: 'lens',
        };
        if (group === 'location' && [1, 2, 3, 4, 5, 6].includes(tag)) result[`gps${tag}`] = value;
        else if (names[tag]) result[names[tag]] = value;
      }
    };
    parse(view.getUint32(4, little));
    for (const [key, tag, ref] of [
      ['latitude', 'gps2', 'gps1'],
      ['longitude', 'gps4', 'gps3'],
    ]) {
      const v = result[tag] as number[];
      if (Array.isArray(v) && v.length === 3)
        result[key] =
          (v[0] + v[1] / 60 + v[2] / 3600) * (['S', 'W'].includes(String(result[ref])) ? -1 : 1);
    }
  } catch {
    result.warning = 'Some EXIF fields are malformed or unsupported.';
  }
  return result;
}
export function jpegSegments(b: Uint8Array) {
  if (b[0] !== 255 || b[1] !== 216) throw new Error('Not a JPEG file.');
  const segments: { marker: number; start: number; end: number; data: Uint8Array }[] = [];
  let pos = 2;
  while (pos < b.length) {
    const start = pos;
    if (b[pos++] !== 255) throw new Error('Malformed JPEG marker.');
    while (b[pos] === 255) pos++;
    const marker = b[pos++];
    if (marker === 0xda || marker === 0xd9) {
      segments.push({ marker, start, end: b.length, data: b.subarray(pos) });
      return segments;
    }
    if (marker === 1 || (marker >= 0xd0 && marker <= 0xd7)) {
      segments.push({ marker, start, end: pos, data: new Uint8Array() });
      continue;
    }
    if (pos + 2 > b.length) throw new Error('Truncated JPEG.');
    const length = (b[pos] << 8) | b[pos + 1];
    if (length < 2 || pos + length > b.length) throw new Error('Truncated JPEG segment.');
    segments.push({ marker, start, end: pos + length, data: b.subarray(pos + 2, pos + length) });
    pos += length;
  }
  throw new Error('JPEG scan data is missing.');
}
function pngChunks(b: Uint8Array) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const chunks: { type: string; start: number; end: number; data: Uint8Array }[] = [];
  let pos = 8;
  while (pos + 12 <= b.length) {
    const n = v.getUint32(pos);
    if (n > 100 * 1048576 || pos + 12 + n > b.length) throw new Error('Truncated PNG chunk.');
    const type = ascii(b.subarray(pos + 4, pos + 8));
    chunks.push({ type, start: pos, end: pos + 12 + n, data: b.subarray(pos + 8, pos + 8 + n) });
    pos += 12 + n;
    if (type === 'IEND') return chunks;
  }
  throw new Error('PNG end chunk is missing.');
}
function webpChunks(b: Uint8Array) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (v.getUint32(4, true) + 8 !== b.length) throw new Error('Invalid WebP container length.');
  const chunks: { type: string; data: Uint8Array; raw: Uint8Array }[] = [];
  let pos = 12;
  while (pos + 8 <= b.length) {
    const n = v.getUint32(pos + 4, true),
      end = pos + 8 + n + (n % 2);
    if (end > b.length) throw new Error('Truncated WebP chunk.');
    chunks.push({
      type: ascii(b.subarray(pos, pos + 4)),
      data: b.subarray(pos + 8, pos + 8 + n),
      raw: b.subarray(pos, end),
    });
    pos = end;
  }
  if (pos !== b.length) throw new Error('Invalid WebP padding.');
  return chunks;
}
export function inspectMetadata(bytes: Uint8Array, name: string) {
  const mime = detectType(bytes, name);
  const report: Record<string, unknown> = {
    filename: name,
    size: bytes.length,
    mime,
    scope: 'Container inspection; unlisted tags and codec details may be unsupported.',
  };
  if (mime === 'image/jpeg') {
    const segments = jpegSegments(bytes);
    const fields: Record<string, unknown> = {};
    const markers = [];
    for (const s of segments) {
      if (s.marker === 0xe1 && ascii(s.data.subarray(0, 6)) === 'Exif\0\0')
        Object.assign(fields, exif(s.data));
      if (s.marker === 0xe1 && ascii(s.data.subarray(0, 80)).includes('xmp'))
        fields.xmp = ascii(s.data).slice(0, 20000);
      if (s.marker === 0xe2 && ascii(s.data.subarray(0, 12)).startsWith('ICC_PROFILE'))
        fields.ICC = 'Embedded profile';
      if (s.marker === 0xeb)
        markers.push('APP11: possible content credentials / JUMBF; signature not verified');
      if ([0xc0, 0xc1, 0xc2].includes(s.marker)) {
        report.width = (s.data[3] << 8) | s.data[4];
        report.height = (s.data[1] << 8) | s.data[2];
      }
    }
    report.metadata = fields;
    report.provenance = markers;
  } else if (mime === 'image/png') {
    const chunks = pngChunks(bytes);
    const ihdr = chunks.find((c) => c.type === 'IHDR');
    if (!ihdr || ihdr.data.length !== 13) throw new Error('Invalid PNG header.');
    const v = new DataView(ihdr.data.buffer, ihdr.data.byteOffset, 13);
    report.width = v.getUint32(0);
    report.height = v.getUint32(4);
    report.animation = chunks.some((c) => c.type === 'acTL');
    report.metadata = chunks
      .filter((c) => ['tEXt', 'iTXt', 'zTXt', 'iCCP', 'eXIf', 'tIME'].includes(c.type))
      .map((c) => ({
        type: c.type,
        size: c.data.length,
        value: ['tEXt', 'iTXt'].includes(c.type)
          ? ascii(c.data).slice(0, 20000)
          : 'Binary / compressed metadata',
      }));
  } else if (mime === 'image/webp') {
    const chunks = webpChunks(bytes);
    report.animation = chunks.some((c) => c.type === 'ANIM' || c.type === 'ANMF');
    report.metadata = chunks
      .filter((c) => ['EXIF', 'XMP ', 'ICCP'].includes(c.type))
      .map((c) => ({
        type: c.type,
        size: c.data.length,
        value:
          c.type === 'EXIF'
            ? exif(c.data)
            : c.type === 'XMP '
              ? ascii(c.data).slice(0, 20000)
              : 'Embedded ICC profile',
      }));
    const ext = chunks.find((c) => c.type === 'VP8X');
    if (ext?.data.length === 10) {
      report.width = 1 + ext.data[4] + (ext.data[5] << 8) + (ext.data[6] << 16);
      report.height = 1 + ext.data[7] + (ext.data[8] << 8) + (ext.data[9] << 16);
    } else {
      const frame = chunks.find((c) => c.type === 'VP8 ' || c.type === 'VP8L');
      if (
        frame?.type === 'VP8 ' &&
        frame.data.length >= 10 &&
        frame.data[3] === 0x9d &&
        frame.data[4] === 1 &&
        frame.data[5] === 0x2a
      ) {
        report.width = (frame.data[6] | (frame.data[7] << 8)) & 0x3fff;
        report.height = (frame.data[8] | (frame.data[9] << 8)) & 0x3fff;
      } else if (frame?.type === 'VP8L' && frame.data.length >= 5 && frame.data[0] === 0x2f) {
        const packed = new DataView(
          frame.data.buffer,
          frame.data.byteOffset,
          frame.data.length,
        ).getUint32(1, true);
        report.width = (packed & 0x3fff) + 1;
        report.height = ((packed >>> 14) & 0x3fff) + 1;
      }
    }
  } else if (mime === 'image/gif') {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
    report.width = v.getUint16(6, true);
    report.height = v.getUint16(8, true);
    report.animation = 'May be animated; conversion exports first frame only.';
  } else if (mime === 'image/bmp' && bytes.length >= 26) {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.length),
      header = v.getUint32(14, true);
    if (header === 12) {
      report.width = v.getUint16(18, true);
      report.height = v.getUint16(20, true);
    } else if (header >= 40) {
      report.width = v.getInt32(18, true);
      report.height = Math.abs(v.getInt32(22, true));
    }
  }
  if (Number(report.width) * Number(report.height) > 24_000_000)
    report.resourceWarning = 'Exceeds the 24 megapixel image processing limit.';
  return report;
}
function jpegAPP1(data: Uint8Array) {
  if (data.length > 65533) throw new Error('Metadata exceeds JPEG segment size.');
  return concat([
    new Uint8Array([255, 225, (data.length + 2) >> 8, (data.length + 2) & 255]),
    data,
  ]);
}
export function cleanMetadata(bytes: Uint8Array, name: string, keepICC = true): Uint8Array {
  const mime = detectType(bytes, name);
  if (mime === 'image/jpeg') {
    const parts = [bytes.subarray(0, 2)];
    for (const s of jpegSegments(bytes)) {
      const optional = (s.marker >= 0xe1 && s.marker <= 0xef) || s.marker === 0xfe;
      if (
        optional &&
        !(keepICC && s.marker === 0xe2 && ascii(s.data.subarray(0, 12)).startsWith('ICC_PROFILE'))
      ) {
        if (s.marker === 0xe1) {
          const orientation = Number(exif(s.data).orientation);
          if (orientation > 1 && orientation <= 8) {
            const tiff = new Uint8Array([
              69,
              120,
              105,
              102,
              0,
              0,
              73,
              73,
              42,
              0,
              8,
              0,
              0,
              0,
              1,
              0,
              18,
              1,
              3,
              0,
              1,
              0,
              0,
              0,
              orientation,
              0,
              0,
              0,
              0,
              0,
              0,
              0,
            ]);
            parts.push(jpegAPP1(tiff));
          }
        }
        continue;
      }
      parts.push(bytes.subarray(s.start, s.end));
    }
    return concat(parts);
  }
  if (mime === 'image/png')
    return concat([
      bytes.subarray(0, 8),
      ...pngChunks(bytes)
        .filter(
          (c) =>
            !['tEXt', 'iTXt', 'zTXt', 'eXIf', 'tIME', ...(!keepICC ? ['iCCP'] : [])].includes(
              c.type,
            ),
        )
        .map((c) => bytes.subarray(c.start, c.end)),
    ]);
  if (mime === 'image/webp') {
    const chunks = webpChunks(bytes)
      .filter((c) => !['EXIF', 'XMP ', ...(!keepICC ? ['ICCP'] : [])].includes(c.type))
      .map((c) => {
        const raw = c.raw.slice();
        if (c.type === 'VP8X') raw[8] &= ~(0x08 | 0x04 | (!keepICC ? 0x20 : 0));
        return raw;
      });
    const result = concat([bytes.subarray(0, 12), ...chunks]);
    new DataView(result.buffer).setUint32(4, result.length - 8, true);
    return result;
  }
  throw new Error('Lossless metadata cleanup supports JPEG, PNG and WebP only.');
}
export async function processMetadata(
  operation: string,
  inputs: EngineInput[],
  o: Settings,
  ctx: EngineContext,
): Promise<EngineOutput[]> {
  const outputs: EngineOutput[] = [];
  for (const f of inputs) {
    checkCancelled(ctx);
    ctx.progress({ stage: `Inspecting ${f.name}` });
    const before = inspectMetadata(f.bytes, f.name),
      mime = String(before.mime);
    if (operation === 'inspect') {
      const summary = JSON.stringify(before, null, 2);
      outputs.push({
        name: outputName(f.name, 'metadata', 'json'),
        bytes: encode(summary),
        mime: 'application/json',
        summary,
      });
      continue;
    }
    let bytes: Uint8Array;
    if (operation === 'copyright') {
      if (mime !== 'image/jpeg')
        throw new Error('Copyright editing currently supports JPEG XMP only.');
      const esc = (s: string) =>
        s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
      const xmp = encode(
        `http://ns.adobe.com/xap/1.0/\0<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:rights><rdf:Alt><rdf:li xml:lang="x-default">${esc(String(o.copyright || ''))}</rdf:li></rdf:Alt></dc:rights><dc:creator><rdf:Seq><rdf:li>${esc(String(o.author || ''))}</rdf:li></rdf:Seq></dc:creator></rdf:Description></rdf:RDF></x:xmpmeta>`,
      );
      bytes = concat([
        f.bytes.subarray(0, 2),
        jpegAPP1(xmp),
        ...jpegSegments(f.bytes)
          .filter((s) => !(s.marker === 0xe1 && ascii(s.data.subarray(0, 80)).includes('xmp')))
          .map((s) => f.bytes.subarray(s.start, s.end)),
      ]);
    } else bytes = cleanMetadata(f.bytes, f.name, o.keepICC !== false);
    const after = inspectMetadata(bytes, f.name);
    outputs.push({
      name: outputName(f.name, operation, mime.split('/')[1]),
      bytes,
      mime,
      summary: JSON.stringify(
        {
          before,
          after,
          note: 'JPEG orientation is retained to preserve display. Cleanup of editable metadata does not determine authorship or AI origin; removing credential blocks can invalidate verification.',
        },
        null,
        2,
      ),
    });
  }
  return outputs;
}
