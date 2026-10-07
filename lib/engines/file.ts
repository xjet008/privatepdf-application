import {
  encode,
  outputName,
  checkCancelled,
  type EngineInput,
  type EngineOutput,
  type Settings,
  type EngineContext,
} from '../platform/types';
export async function boundedZip(bytes: Uint8Array) {
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(bytes, { checkCRC32: false, createFolders: false });
  const entries = Object.values(zip.files);
  if (entries.length > 2000) throw new Error('Archive exceeds 2,000 entries.');
  let total = 0;
  for (const entry of entries) {
    const original =
      (entry as unknown as { unsafeOriginalName?: string }).unsafeOriginalName || entry.name;
    if (
      original.startsWith('/') ||
      original.startsWith('\\') ||
      /^[A-Za-z]:/.test(original) ||
      original.split(/[\\/]/).some((p) => p === '..') ||
      /[\x00-\x1f]/.test(original)
    )
      throw new Error('Unsafe archive path.');
    const info = (
      entry as unknown as { _data?: { uncompressedSize: number; compressedSize: number } }
    )._data;
    if (info) {
      total += info.uncompressedSize;
      if (
        info.uncompressedSize > 100 * 1048576 ||
        total > 200 * 1048576 ||
        info.uncompressedSize > Math.max(1, info.compressedSize) * 200
      )
        throw new Error(
          'Archive expansion limit exceeded (200 MB total, 100 MB per entry, 200:1 ratio).',
        );
    }
  }
  return zip;
}
interface ZipStream {
  on(event: 'data', callback: (chunk: Uint8Array) => void): ZipStream;
  on(event: 'error', callback: (error: Error) => void): ZipStream;
  on(event: 'end', callback: () => void): ZipStream;
  pause(): ZipStream;
  resume(): ZipStream;
}
export async function extractEntry(
  entry: import('jszip').JSZipObject,
  max = 100 * 1048576,
): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const chunks: Uint8Array[] = [];
    let size = 0,
      stopped = false;
    const stream = (
      entry as unknown as { internalStream: (type: string) => ZipStream }
    ).internalStream('uint8array');
    stream
      .on('data', (chunk) => {
        if (stopped) return;
        size += chunk.length;
        if (size > max) {
          stopped = true;
          stream.pause();
          reject(new Error('Actual archive expansion exceeded the safe limit.'));
          return;
        }
        chunks.push(chunk);
      })
      .on('error', (e) => {
        if (!stopped) reject(e);
      })
      .on('end', () => {
        if (stopped) return;
        const bytes = new Uint8Array(size);
        let at = 0;
        for (const chunk of chunks) {
          bytes.set(chunk, at);
          at += chunk.length;
        }
        resolve(bytes);
      })
      .resume();
  });
}
export async function processFiles(
  operation: string,
  inputs: EngineInput[],
  o: Settings,
  ctx: EngineContext,
): Promise<EngineOutput[]> {
  const outputs: EngineOutput[] = [];
  const hashes = new Map<string, string[]>();
  if (operation === 'zip') {
    const { default: JSZip } = await import('jszip');
    const zip = new JSZip();
    inputs.forEach((f, i) =>
      zip.file(
        `${String(i + 1).padStart(3, '0')}-${f.name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')}`,
        f.bytes,
      ),
    );
    return [
      {
        name: 'workspace.zip',
        bytes: await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' }, (p) =>
          ctx.progress({ stage: 'Creating ZIP', completed: Math.floor(p.percent), total: 100 }),
        ),
        mime: 'application/zip',
      },
    ];
  }
  for (let i = 0; i < inputs.length; i++) {
    checkCancelled(ctx);
    const f = inputs[i];
    ctx.progress({ stage: `Processing ${f.name}`, completed: i, total: inputs.length });
    if (['hash', 'verify', 'duplicates'].includes(operation)) {
      const algorithm = operation === 'duplicates' ? 'SHA-256' : String(o.algorithm || 'SHA-256');
      const hash = Array.from(
        new Uint8Array(await crypto.subtle.digest(algorithm, Uint8Array.from(f.bytes).buffer)),
      )
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      if (operation === 'duplicates') {
        hashes.set(hash, [...(hashes.get(hash) || []), f.name]);
        continue;
      }
      if (
        operation === 'verify' &&
        !new RegExp(`^[a-fA-F0-9]{${hash.length}}$`).test(String(o.expected || ''))
      )
        throw new Error(`Expected checksum must contain ${hash.length} hexadecimal characters.`);
      const report = JSON.stringify(
        {
          file: f.name,
          algorithm,
          checksum: hash,
          ...(operation === 'verify' ? { matches: hash === String(o.expected).toLowerCase() } : {}),
        },
        null,
        2,
      );
      outputs.push({
        name: outputName(f.name, operation, 'json'),
        bytes: encode(report),
        mime: 'application/json',
        summary: report,
      });
    } else if (operation === 'rename') {
      const ext = f.name.includes('.') ? '.' + f.name.split('.').pop() : '';
      let name = String(o.pattern || '{name}-{n}')
        .replaceAll('{name}', f.name.replace(/\.[^.]+$/, ''))
        .replaceAll('{n}', String(Number(o.start || 0) + i))
        .replaceAll('{date}', new Date().toISOString().slice(0, 10));
      name = name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 180);
      if (!name.trim() || /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(name))
        throw new Error('Choose a valid filename pattern.');
      outputs.push({ ...f, name: name + ext, mime: f.mime || 'application/octet-stream' });
    } else if (operation === 'base64') {
      if (f.bytes.length > 20 * 1048576)
        throw new Error('Base64 encoding limit is 20 MB per file.');
      let binary = '';
      for (let j = 0; j < f.bytes.length; j += 8192)
        binary += String.fromCharCode(...f.bytes.subarray(j, j + 8192));
      outputs.push({
        name: outputName(f.name, 'base64', 'txt'),
        bytes: encode(btoa(binary)),
        mime: 'text/plain',
      });
    } else if (operation === 'unzip' || operation === 'zip-inspect') {
      const zip = await boundedZip(f.bytes);
      const files = Object.values(zip.files).filter((e) => !e.dir);
      let expanded = 0;
      const report = [];
      for (const entry of files) {
        checkCancelled(ctx);
        const bytes = await extractEntry(entry, Math.min(100 * 1048576, 200 * 1048576 - expanded));
        expanded += bytes.length;
        report.push({ name: entry.name, size: bytes.length });
        if (operation === 'unzip')
          outputs.push({
            name: entry.name.replaceAll('/', '_').replaceAll('\\', '_'),
            bytes,
            mime: 'application/octet-stream',
          });
      }
      if (operation === 'zip-inspect') {
        const summary = JSON.stringify(report, null, 2);
        outputs.push({
          name: outputName(f.name, 'entries', 'json'),
          bytes: encode(summary),
          mime: 'application/json',
          summary,
        });
      }
    } else throw new Error('Unknown file operation.');
  }
  if (operation === 'duplicates') {
    const summary = JSON.stringify(
      {
        groups: [...hashes]
          .filter(([, names]) => names.length > 1)
          .map(([sha256, files]) => ({ sha256, files })),
        filesScanned: inputs.length,
      },
      null,
      2,
    );
    outputs.push({
      name: 'duplicates.json',
      bytes: encode(summary),
      mime: 'application/json',
      summary,
    });
  }
  const used = new Set<string>();
  for (const out of outputs) {
    let name = out.name,
      n = 2;
    while (used.has(name))
      name = `${out.name.replace(/\.[^.]+$/, '')}-${n++}${out.name.includes('.') ? '.' + out.name.split('.').pop() : ''}`;
    out.name = name;
    used.add(name);
  }
  return outputs;
}
