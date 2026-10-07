import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { InputFile, Options, ResultFile } from './pdf-engine';
import { parsePages, zipResults } from './pdf-engine';
import type { ToolId } from './catalog';

export async function openRendered(bytes: Uint8Array): Promise<PDFDocumentProxy> {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.mjs';
  const task = pdfjs.getDocument({
    data: bytes.slice(),
    cMapUrl: '/pdfjs/cmaps/',
    cMapPacked: true,
    standardFontDataUrl: '/pdfjs/standard_fonts/',
    wasmUrl: '/pdfjs/wasm/',
  });
  try {
    return await task.promise;
  } catch (error) {
    await task.destroy();
    throw error;
  }
}
export async function renderPage(doc: PDFDocumentProxy, pageNumber: number, scale = 1) {
  const page = await doc.getPage(pageNumber);
  const viewport = page.getViewport({ scale });
  if (viewport.width * viewport.height > 24_000_000)
    throw new Error('This page is too large to render safely. Use a lower export resolution.');
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Your browser does not support document previews.');
  await page.render({ canvas, canvasContext: context, viewport, background: 'rgb(255,255,255)' })
    .promise;
  page.cleanup();
  return canvas;
}
async function getPageTexts(doc: PDFDocumentProxy, progress: (message: string) => void) {
  const pages: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    progress(`Reading page ${i} of ${doc.numPages}…`);
    const page = await doc.getPage(i),
      content = await page.getTextContent();
    pages.push(
      content.items
        .map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : ''))
        .join('')
        .trim(),
    );
    page.cleanup();
  }
  return pages;
}
export async function processRendered(
  id: ToolId,
  files: InputFile[],
  o: Options,
  progress: (message: string) => void,
): Promise<ResultFile[]> {
  if (id === 'compare') {
    if (files.length !== 2) throw new Error('Choose exactly two PDFs to compare.');
    const docs: PDFDocumentProxy[] = [];
    try {
      docs.push(await openRendered(files[0].bytes));
      docs.push(await openRendered(files[1].bytes));
      const [a, b] = await Promise.all(docs.map((doc) => getPageTexts(doc, progress)));
      const differences = Array.from({ length: Math.max(a.length, b.length) }, (_, i) => ({
        page: i + 1,
        status:
          i >= a.length
            ? 'added'
            : i >= b.length
              ? 'removed'
              : a[i] === b[i]
                ? 'unchanged'
                : 'text changed',
        before: a[i] ?? null,
        after: b[i] ?? null,
      }));
      const report = JSON.stringify(
        {
          before: files[0].name,
          after: files[1].name,
          changedPages: differences.filter((d) => d.status !== 'unchanged').length,
          note: 'Compares extracted text only. Image, layout, font, annotation, and scanned-page differences are not detected.',
          pages: differences,
        },
        null,
        2,
      );
      return [
        {
          name: 'comparison.json',
          bytes: new TextEncoder().encode(report),
          mime: 'application/json',
          summary: report,
        },
      ];
    } finally {
      await Promise.all(docs.map((doc) => doc.loadingTask.destroy()));
    }
  }
  const results: ResultFile[] = [];
  for (const file of files) {
    const doc = await openRendered(file.bytes);
    const base = file.name.replace(/\.[^.]+$/, '');
    try {
      if (id === 'pdf-images') {
        const pages = parsePages(o.pages, doc.numPages),
          images: ResultFile[] = [];
        for (const i of pages) {
          progress(`Rendering page ${i + 1} of ${doc.numPages}…`);
          const canvas = await renderPage(doc, i + 1, o.scale);
          const blob = await new Promise<Blob | null>((resolve) =>
            canvas.toBlob(resolve, `image/${o.format}`, 0.9),
          );
          canvas.width = canvas.height = 0;
          if (!blob) throw new Error('Unable to export this page image.');
          if (blob.type !== `image/${o.format}`)
            throw new Error(
              `Your browser cannot encode ${o.format.toUpperCase()}. Choose PNG or JPEG.`,
            );
          images.push({
            name: `page_${String(i + 1).padStart(4, '0')}.${o.format === 'jpeg' ? 'jpg' : o.format}`,
            bytes: new Uint8Array(await blob.arrayBuffer()),
            mime: `image/${o.format}`,
          });
        }
        results.push(await zipResults(images, `${base}_images.zip`));
      } else {
        const all = await getPageTexts(doc, progress);
        const selected = parsePages(o.pages, doc.numPages);
        if (!selected.some((i) => all[i].trim()))
          throw new Error(
            'No selectable text was found. Use Recognize text (OCR) for scanned pages.',
          );
        if (id === 'word') {
          const { Document, Packer, Paragraph, TextRun } = await import('docx');
          const word = new Document({
            sections: [
              {
                children: selected.flatMap((i, index) => [
                  new Paragraph({
                    children: [new TextRun({ text: `Page ${i + 1}`, bold: true })],
                    pageBreakBefore: index > 0,
                  }),
                  ...all[i].split('\n').map((text) => new Paragraph({ text })),
                ]),
              },
            ],
          });
          const blob = await Packer.toBlob(word);
          results.push({
            name: `${base}.docx`,
            bytes: new Uint8Array(await blob.arrayBuffer()),
            mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            summary:
              'Text export complete. Original layouts, images, and tables are not preserved.',
          });
        } else {
          const text = selected.map((i) => `--- Page ${i + 1} ---\n${all[i]}`).join('\n\n');
          results.push({
            name: `${base}.txt`,
            bytes: new TextEncoder().encode(text),
            mime: 'text/plain',
            summary: text,
          });
        }
      }
    } finally {
      await doc.loadingTask.destroy();
    }
  }
  return results;
}
