import { detectType } from './detection';
import {
  checkCancelled,
  encode,
  outputName,
  type EngineInput,
  type EngineOutput,
  type Settings,
  type EngineContext,
} from '../platform/types';
export async function processOCR(
  operation: string,
  inputs: EngineInput[],
  o: Settings,
  ctx: EngineContext,
): Promise<EngineOutput[]> {
  if (!o.loadAssets)
    throw new Error(
      'Enable local English OCR assets first. About 7 MB of model and selected WASM code load from this application; file contents stay local.',
    );
  if (operation === 'redact' && !String(o.find || '').trim())
    throw new Error('Enter a word or phrase to redact.');
  const { createWorker, OEM } = await import('tesseract.js');
  let worker: Awaited<ReturnType<typeof createWorker>> | undefined;
  let cancelled = false;
  const cancel = () => {
    cancelled = true;
    void worker?.terminate();
  };
  ctx.signal?.addEventListener('abort', cancel, { once: true });
  const out: EngineOutput[] = [];
  try {
    worker = await createWorker('eng', OEM.LSTM_ONLY, {
      workerPath: '/ocr/worker.min.js',
      corePath: '/ocr/',
      langPath: '/ocr/',
      workerBlobURL: false,
      cacheMethod: 'none',
      logger: (p) => {
        if (!cancelled)
          ctx.progress({
            stage: `OCR: ${p.status}`,
            completed: Math.round(p.progress * 100),
            total: 100,
          });
      },
    });
    if (cancelled) {
      await worker.terminate();
      checkCancelled(ctx);
    }
    const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
    const { openRendered, renderPage } = await import('../pdf-renderer');
    for (const f of inputs) {
      checkCancelled(ctx);
      const pdf =
        detectType(f.bytes, f.name) === 'application/pdf' ? await openRendered(f.bytes) : null;
      const result = await PDFDocument.create(),
        font = await result.embedFont(StandardFonts.Helvetica),
        texts: string[] = [];
      let hits = 0,
        omitted = 0;
      try {
        const count = pdf?.numPages || 1;
        for (let i = 1; i <= count; i++) {
          checkCancelled(ctx);
          ctx.progress({ stage: `OCR page ${i} of ${count}`, completed: i - 1, total: count });
          let canvas: HTMLCanvasElement;
          if (pdf)
            canvas = await renderPage(pdf, i, Math.min(2, Math.max(1, Number(o.scale || 1.5))));
          else {
            const blob = new Blob([Uint8Array.from(f.bytes).buffer], {
              type: detectType(f.bytes, f.name),
            });
            const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
            if (bitmap.width * bitmap.height > 24_000_000) {
              bitmap.close();
              throw new Error('OCR image exceeds 24 megapixels.');
            }
            canvas = document.createElement('canvas');
            canvas.width = bitmap.width;
            canvas.height = bitmap.height;
            canvas.getContext('2d')!.drawImage(bitmap, 0, 0);
            bitmap.close();
          }
          try {
            const { data } = await worker.recognize(canvas, {}, { text: true, blocks: true });
            checkCancelled(ctx);
            texts.push(data.text);
            const words =
              data.blocks?.flatMap((b) =>
                b.paragraphs.flatMap((p) => p.lines.flatMap((l) => l.words)),
              ) || [];
            if (operation === 'text') continue;
            if (operation === 'redact') {
              const query = String(o.find).toLocaleLowerCase();
              let cursor = 0;
              const spans = words.map((w) => {
                const start = cursor;
                cursor += w.text.length + 1;
                return { word: w, start, end: cursor - 1 };
              });
              const text = words
                .map((w) => w.text)
                .join(' ')
                .toLocaleLowerCase();
              let at = 0;
              const selected = new Set<number>();
              while ((at = text.indexOf(query, at)) !== -1) {
                hits++;
                spans.forEach((s, j) => {
                  if (s.end > at && s.start < at + query.length) selected.add(j);
                });
                at += Math.max(1, query.length);
              }
              const c = canvas.getContext('2d')!;
              c.fillStyle = '#000000';
              selected.forEach((j) => {
                const b = words[j].bbox;
                c.fillRect(
                  Math.max(0, b.x0 - 3),
                  Math.max(0, b.y0 - 3),
                  b.x1 - b.x0 + 6,
                  b.y1 - b.y0 + 6,
                );
              });
            }
            const image = await result.embedPng(canvas.toDataURL('image/png'));
            const scale = pdf ? Math.min(2, Math.max(1, Number(o.scale || 1.5))) : 1;
            const width = canvas.width / scale,
              height = canvas.height / scale;
            const page = result.addPage([width, height]);
            page.drawImage(image, { x: 0, y: 0, width, height });
            if (operation === 'searchable')
              for (const word of words) {
                const b = word.bbox,
                  wordText = word.text.replace(/[\r\n]/g, ' ');
                try {
                  font.encodeText(wordText);
                  const size = Math.max(1, (b.y1 - b.y0) / scale);
                  page.drawText(wordText, {
                    x: b.x0 / scale,
                    y: height - b.y1 / scale,
                    size,
                    font,
                    color: rgb(0, 0, 0),
                    opacity: 0,
                    maxWidth: Math.max(1, (b.x1 - b.x0) / scale),
                  });
                } catch {
                  omitted++;
                }
              }
          } finally {
            canvas.width = canvas.height = 1;
          }
        }
        if (operation === 'redact' && !hits)
          throw new Error(
            'OCR found no matching text. Try another phrase and review scan quality; no redacted file was created.',
          );
        out.push(
          operation === 'text'
            ? {
                name: outputName(f.name, 'ocr', 'txt'),
                bytes: encode(texts.join('\n\n')),
                mime: 'text/plain',
                summary: texts.join('\n\n').slice(0, 50000),
              }
            : {
                name: outputName(f.name, operation, 'pdf'),
                bytes: await result.save(),
                mime: 'application/pdf',
                summary:
                  operation === 'redact'
                    ? `${hits} OCR matches burned out of rebuilt page images. Original objects, text, metadata, annotations, attachments and forms are not copied. English OCR can miss words; inspect every page before sharing. Output has no selectable text.`
                    : `Searchable English OCR overlay; ${omitted} unsupported words omitted. Page content is rasterized; forms and annotations become visible pixels. Review recognition accuracy.`,
              },
        );
      } finally {
        await pdf?.loadingTask.destroy();
      }
    }
  } finally {
    ctx.signal?.removeEventListener('abort', cancel);
    await worker?.terminate();
  }
  return out;
}
