export const providerCapabilities = [
  {
    id: 'direct',
    name: 'Direct public URL',
    mode: 'PUBLIC_DIRECT',
    description: 'Browser GET/HEAD with CORS permission; no credentials or proxy.',
  },
  {
    id: 'social',
    name: 'Social and protected providers',
    mode: 'MANUAL_ONLY',
    description:
      'Use the provider’s official download/export and open the local file. No private-account scraping or DRM handling.',
  },
] as const;
export type ImportResource = {
  url: string;
  domain: string;
  mime: string;
  size: number | null;
  filename: string;
};
export function validatePublicURL(value: string) {
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password)
    throw new Error('Use an HTTP(S) URL without embedded login credentials.');
  return url;
}
export async function analyzeURL(value: string, signal?: AbortSignal): Promise<ImportResource> {
  const url = validatePublicURL(value);
  const response = await fetch(url, {
    method: 'HEAD',
    mode: 'cors',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal,
  });
  if (!response.ok)
    throw new Error(
      `Source returned ${response.status}. Use an accessible direct URL or an official local export.`,
    );
  const mime = response.headers.get('content-type')?.split(';')[0] || 'application/octet-stream';
  if (mime === 'text/html')
    throw new Error(
      'This is a web page. Supply a direct file URL or use the website’s official export. Page scraping is not enabled.',
    );
  const size = response.headers.get('content-length');
  if (size && Number(size) > 100 * 1048576)
    throw new Error('Resource exceeds the 100 MB import limit.');
  return {
    url: response.url,
    domain: new URL(response.url).host,
    mime,
    size: size ? Number(size) : null,
    filename: decodeURIComponent(
      new URL(response.url).pathname.split('/').pop() || 'imported-file',
    ).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_'),
  };
}
export async function importResource(
  resource: ImportResource,
  signal?: AbortSignal,
): Promise<File> {
  const response = await fetch(validatePublicURL(resource.url), {
    mode: 'cors',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    signal,
  });
  if (!response.ok || !response.body)
    throw new Error('Resource could not be retrieved. Check source permissions and CORS.');
  const reader = response.body.getReader(),
    chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 100 * 1048576) throw new Error('Import exceeded 100 MB and was stopped.');
      chunks.push(value);
    }
  } finally {
    await reader.cancel();
  }
  return new File(
    chunks.map((c) => Uint8Array.from(c).buffer),
    resource.filename,
    { type: response.headers.get('content-type') || resource.mime },
  );
}
