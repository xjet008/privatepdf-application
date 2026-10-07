export function detectType(bytes: Uint8Array, name = ''): string {
  const s = (start: number, length: number) =>
    String.fromCharCode(...bytes.subarray(start, start + length));
  if (s(0, 5) === '%PDF-') return 'application/pdf';
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (s(1, 3) === 'PNG' && bytes[0] === 137) return 'image/png';
  if (s(0, 4) === 'RIFF' && s(8, 4) === 'WEBP') return 'image/webp';
  if (s(0, 3) === 'GIF') return 'image/gif';
  if (s(0, 2) === 'BM') return 'image/bmp';
  if ((s(0, 2) === 'II' && bytes[2] === 42) || (s(0, 2) === 'MM' && bytes[3] === 42))
    return 'image/tiff';
  if (s(4, 4) === 'ftyp') {
    const brand = s(8, 4);
    return /avif|avis/.test(brand)
      ? 'image/avif'
      : /heic|heix|mif1/.test(brand)
        ? 'image/heic'
        : 'video/mp4';
  }
  if (s(0, 4) === 'RIFF' && s(8, 4) === 'WAVE') return 'audio/wav';
  if (s(0, 3) === 'ID3' || (bytes[0] === 255 && (bytes[1] & 0xe0) === 0xe0)) return 'audio/mpeg';
  if (s(0, 4) === 'fLaC') return 'audio/flac';
  if (s(0, 4) === 'OggS') return 'audio/ogg';
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3)
    return 'video/webm';
  if (s(0, 2) === 'PK' && [3, 5, 7].includes(bytes[2])) {
    const ext = name.split('.').pop()?.toLowerCase();
    return ext === 'docx'
      ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      : ext === 'xlsx'
        ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        : ext === 'pptx'
          ? 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
          : 'application/zip';
  }
  if (bytes.subarray(0, 4096).some((b) => b === 0)) return 'application/octet-stream';
  const ext = name.split('.').pop()?.toLowerCase();
  return ext === 'json'
    ? 'application/json'
    : ext === 'csv'
      ? 'text/csv'
      : ext === 'tsv'
        ? 'text/tab-separated-values'
        : ext === 'svg'
          ? 'image/svg+xml'
          : ext === 'xml'
            ? 'application/xml'
            : 'text/plain';
}
export const byteSize = (n: number) =>
  n < 1024
    ? `${n} B`
    : n < 1048576
      ? `${(n / 1024).toFixed(1)} KB`
      : `${(n / 1048576).toFixed(1)} MB`;
