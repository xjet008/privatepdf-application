import { boundedZip, extractEntry } from './file';
import {
  encode,
  outputName,
  checkCancelled,
  type EngineInput,
  type EngineOutput,
  type Settings,
  type EngineContext,
} from '../platform/types';
export async function processOffice(
  operation: string,
  inputs: EngineInput[],
  _o: Settings,
  ctx: EngineContext,
): Promise<EngineOutput[]> {
  const outputs: EngineOutput[] = [];
  for (const f of inputs) {
    const zip = await boundedZip(f.bytes);
    if (!zip.file('[Content_Types].xml'))
      throw new Error(
        'Not a valid OOXML document. Legacy binary Office files and macros are unsupported.',
      );
    const files = Object.values(zip.files).filter((e) => !e.dir);
    checkCancelled(ctx);
    if (operation === 'images') {
      for (const entry of files.filter((e) => /^(word|xl|ppt)\/media\//.test(e.name))) {
        checkCancelled(ctx);
        outputs.push({
          name: `${f.name.replace(/\.[^.]+$/, '')}-${entry.name.split('/').pop()}`,
          bytes: await entry.async('uint8array'),
          mime: 'application/octet-stream',
        });
      }
      if (!outputs.length) throw new Error('No embedded media found.');
      continue;
    }
    const paths =
      operation === 'metadata'
        ? ['docProps/core.xml', 'docProps/app.xml']
        : zip.file('word/document.xml')
          ? ['word/document.xml']
          : files
              .filter((e) => /^ppt\/slides\/slide\d+\.xml$/.test(e.name))
              .sort(
                (a, b) =>
                  Number(a.name.match(/slide(\d+)/)?.[1]) - Number(b.name.match(/slide(\d+)/)?.[1]),
              )
              .map((e) => e.name);
    if (!paths.length) throw new Error('Text extraction supports DOCX and PPTX only.');
    const parts = [];
    for (const path of paths) {
      const file = zip.file(path);
      if (!file) continue;
      ctx.progress({ stage: `Reading ${path}` });
      const xml = new TextDecoder().decode(await extractEntry(file, 5 * 1048576));
      if (/<!DOCTYPE|<!ENTITY/i.test(xml))
        throw new Error('XML entities and document types are unsupported.');
      const doc = new DOMParser().parseFromString(xml, 'application/xml');
      if (doc.querySelector('parsererror')) throw new Error('Malformed Office XML.');
      if (operation === 'metadata')
        parts.push(
          Object.fromEntries(
            Array.from(doc.documentElement.children).map((el) => [el.localName, el.textContent]),
          ),
        );
      else
        parts.push(
          Array.from(doc.getElementsByTagNameNS('*', 'p'))
            .map((p) =>
              Array.from(p.getElementsByTagNameNS('*', 't'))
                .map((t) => t.textContent || '')
                .join(''),
            )
            .join('\n'),
        );
    }
    const summary = operation === 'metadata' ? JSON.stringify(parts, null, 2) : parts.join('\n\n');
    outputs.push({
      name: outputName(f.name, operation, operation === 'metadata' ? 'json' : 'txt'),
      bytes: encode(summary),
      mime: operation === 'metadata' ? 'application/json' : 'text/plain',
      summary,
    });
  }
  return outputs;
}
