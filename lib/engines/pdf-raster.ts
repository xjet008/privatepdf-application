import { PDFDocument } from 'pdf-lib';
import { parsePages } from '../pdf-engine';
import {
  checkCancelled,
  outputName,
  type EngineInput,
  type EngineOutput,
  type Settings,
  type EngineContext,
} from '../platform/types';
export async function rasterPdf(
  operation: string,
  file: EngineInput,
  o: Settings,
  ctx: EngineContext,
): Promise<EngineOutput> {
  if (!o.allowRaster)
    throw new Error(
      'Confirm raster output first. It replaces text, forms, links and signatures with page pixels.',
    );
  const { openRendered, renderPage } = await import('../pdf-renderer'),
    source = await openRendered(file.bytes),
    target = await PDFDocument.create();
  try {
    const pages = parsePages(String(o.pages || ''), source.numPages);
    if (pages.length > 500) throw new Error('Raster PDF jobs are limited to 500 pages.');
    for (const [i, index] of pages.entries()) {
      checkCancelled(ctx);
      ctx.progress({ stage: `Rendering page ${index + 1}`, completed: i, total: pages.length });
      const p = await source.getPage(index + 1),
        size = p.getViewport({ scale: 1 }),
        canvas = await renderPage(source, index + 1, Number(o.dpi || 144) / 72);
      try {
        checkCancelled(ctx);
        if (operation === 'grayscale') {
          const context = canvas.getContext('2d')!,
            pixels = context.getImageData(0, 0, canvas.width, canvas.height);
          for (let j = 0; j < pixels.data.length; j += 4) {
            const gray = Math.round(
              0.2126 * pixels.data[j] + 0.7152 * pixels.data[j + 1] + 0.0722 * pixels.data[j + 2],
            );
            pixels.data[j] = pixels.data[j + 1] = pixels.data[j + 2] = gray;
          }
          context.putImageData(pixels, 0, 0);
        }
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, 'image/jpeg', Number(o.quality || 75) / 100),
        );
        if (!blob || blob.type !== 'image/jpeg')
          throw new Error('This browser cannot encode the required JPEG pages.');
        checkCancelled(ctx);
        const image = await target.embedJpg(await blob.arrayBuffer()),
          page = target.addPage([size.width, size.height]);
        page.drawImage(image, { x: 0, y: 0, width: size.width, height: size.height });
      } finally {
        canvas.width = canvas.height = 0;
      }
      ctx.progress({ stage: 'Building raster PDF', completed: i + 1, total: pages.length });
    }
    const bytes = await target.save();
    checkCancelled(ctx);
    if (
      operation === 'raster-compress' &&
      pages.length === source.numPages &&
      pages.every((p, i) => p === i) &&
      bytes.length >= file.bytes.length
    )
      return {
        name: outputName(file.name, 'unchanged', 'pdf'),
        bytes: file.bytes.slice(),
        mime: 'application/pdf',
        summary:
          'Raster compression did not produce a smaller file. Original bytes returned unchanged, with the original text and structure retained.',
      };
    return {
      name: outputName(file.name, operation, 'pdf'),
      bytes,
      mime: 'application/pdf',
      summary: `${pages.length} raster pages at ${o.dpi || 144} DPI; JPEG quality ${o.quality || 75}%. ${file.bytes.length.toLocaleString()} → ${bytes.length.toLocaleString()} bytes. Text selection, forms, links, annotations, attachments and certified signatures are not preserved. Originals remain in the tray.`,
    };
  } finally {
    await source.loadingTask.destroy();
  }
}
