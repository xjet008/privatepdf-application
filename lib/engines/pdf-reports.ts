import { parseCSV } from './data';
import { reportPdf, tablePdf } from './pdf-writer';
import { parsePages } from '../pdf-engine';
import {
  checkCancelled,
  encode,
  outputName,
  type EngineInput,
  type EngineOutput,
  type Settings,
  type EngineContext,
} from '../platform/types';
export const htmlEscape = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
const markdownEscape = (value: string) =>
  value
    .replace(/[\\`*_\[\]#]/g, '\\$&')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
export async function dataPdf(
  operation: string,
  file: EngineInput,
  o: Settings,
  ctx: EngineContext,
): Promise<EngineOutput> {
  if (file.bytes.length > 1048576)
    throw new Error('PDF report source files are limited to 1 MB. Split the input first.');
  const text = new TextDecoder('utf-8', { fatal: true }).decode(file.bytes).replace(/^\uFEFF/, '');
  const doc =
    operation === 'csv-pdf'
      ? await tablePdf(
          parseCSV(text, o.delimiter === 'tab' ? '\t' : String(o.delimiter || ',')),
          o,
          ctx,
          file.name,
        )
      : await reportPdf(
          operation === 'json-pdf' ? JSON.stringify(JSON.parse(text), null, 2) : text,
          o,
          ctx,
          operation === 'markdown-pdf' ? 'markdown' : operation === 'json-pdf' ? 'json' : 'plain',
          file.name,
        );
  return {
    name: outputName(file.name, operation, 'pdf'),
    bytes: await doc.save(),
    mime: 'application/pdf',
    summary:
      operation === 'markdown-pdf'
        ? 'Rendered Markdown headings, lists, emphasis, code and blockquotes. HTML, images and Markdown table layouts are not rendered; no external resources are fetched.'
        : operation === 'csv-pdf'
          ? 'Paginated table with repeated header rows. Values are displayed as text; formulas are not executed.'
          : 'Paginated JSON text report; no active content.',
  };
}
export async function extractReport(
  operation: string,
  file: EngineInput,
  o: Settings,
  ctx: EngineContext,
): Promise<EngineOutput> {
  const { openRendered } = await import('../pdf-renderer');
  const doc = await openRendered(file.bytes);
  try {
    if (doc.numPages > 5000) throw new Error('Text reports are limited to 5,000 pages.');
    const selected = parsePages(String(o.pages || ''), doc.numPages),
      pages: {
        page: number;
        width: number;
        height: number;
        rotation: number;
        text: string;
        items: { text: string; x: number; y: number; width: number; height: number }[];
      }[] = [];
    let length = 0;
    for (const [i, index] of selected.entries()) {
      checkCancelled(ctx);
      const page = await doc.getPage(index + 1),
        content = await page.getTextContent(),
        viewport = page.getViewport({ scale: 1 });
      const text = content.items
        .map((t) => ('str' in t ? t.str + (t.hasEOL ? '\n' : ' ') : ''))
        .join('')
        .trim();
      length += text.length;
      if (length > 20_000_000)
        throw new Error('Extracted report text exceeds 20 million characters. Choose fewer pages.');
      const items = content.items.flatMap((t) =>
        'str' in t
          ? [
              {
                text: t.str,
                x: t.transform[4],
                y: t.transform[5],
                width: t.width,
                height: t.height,
              },
            ]
          : [],
      );
      pages.push({
        page: index + 1,
        width: viewport.width,
        height: viewport.height,
        rotation: page.rotate,
        text,
        items,
      });
      page.cleanup();
      ctx.progress({ stage: 'Reading selectable text', completed: i + 1, total: selected.length });
    }
    let result: string, mime: string, ext: string;
    const note =
      'Selectable text only. Scans need OCR first. Reading order follows PDF text items; tables, headings and original layouts are not reconstructed.';
    if (operation === 'word-count') {
      const segmenter = new Intl.Segmenter(undefined, { granularity: 'word' });
      const statistics = pages.map((p) => ({
        page: p.page,
        words: [...segmenter.segment(p.text)].filter((s) => s.isWordLike).length,
        characters: Array.from(p.text).length,
        charactersWithoutWhitespace: Array.from(p.text.replace(/\s/g, '')).length,
      }));
      result = JSON.stringify(
        {
          source: file.name,
          sourcePages: doc.numPages,
          selectedPages: pages.length,
          words: statistics.reduce((n, p) => n + p.words, 0),
          characters: statistics.reduce((n, p) => n + p.characters, 0),
          pages: statistics,
          note: note + ' Word segmentation depends on browser language dictionaries.',
        },
        null,
        2,
      );
      mime = 'application/json';
      ext = 'json';
    } else if (operation === 'pdf-json') {
      result = JSON.stringify(
        {
          source: file.name,
          sourcePages: doc.numPages,
          note:
            note +
            ' Item coordinates are raw PDF coordinates; page dimensions use the rotated visible viewport.',
          pages,
        },
        null,
        2,
      );
      mime = 'application/json';
      ext = 'json';
    } else {
      if (!pages.some((p) => p.text))
        throw new Error('No selectable text was found. Run OCR first, then export.');
      if (operation === 'pdf-markdown') {
        result = pages
          .map((p) => `## Page ${p.page}\n\n${markdownEscape(p.text)}`)
          .join('\n\n---\n\n');
        mime = 'text/markdown';
        ext = 'md';
      } else {
        result = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><title>${htmlEscape(file.name)}</title><style>body{font:16px Georgia,serif;max-width:900px;margin:32px auto;padding:16px}section{break-after:page;border-bottom:1px solid #ddd;padding:20px 0}pre{white-space:pre-wrap;font:inherit}</style></head><body>${pages.map((p) => `<section><h2>Page ${p.page}</h2><pre>${htmlEscape(p.text)}</pre></section>`).join('')}</body></html>`;
        mime = 'text/html';
        ext = 'html';
      }
    }
    return {
      name: outputName(file.name, operation, ext),
      bytes: encode(result),
      mime,
      summary: operation === 'word-count' || operation === 'pdf-json' ? result : note,
    };
  } finally {
    await doc.loadingTask.destroy();
  }
}
