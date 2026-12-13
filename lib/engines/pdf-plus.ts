import { PDFDocument } from 'pdf-lib';
import {
  checkCancelled,
  encode,
  outputName,
  type EngineInput,
  type EngineOutput,
  type Settings,
  type EngineContext,
} from '../platform/types';
const layouts = ['crop', 'nup', 'booklet', 'insert-blank', 'organize'];
const annotations = [
  'add-text',
  'header-footer',
  'stamp',
  'highlight',
  'add-links',
  'remove-annotations',
  'create-form',
];
export async function processPdfPlus(
  operation: string,
  inputs: EngineInput[],
  o: Settings,
  ctx: EngineContext,
): Promise<EngineOutput[]> {
  checkCancelled(ctx);
  if (operation === 'quote-po') {
    return [await (await import('./pdf-business')).generateBusinessDoc(o, ctx)];
  }
  if (operation === 'form-export') {
    if (!inputs.length) throw new Error('Select at least one PDF form in the tray first.');
    return (await import('./pdf-business')).extractFormData(inputs, o, ctx);
  }
  if (operation === 'blank') {
    const { sheetSize } = await import('./pdf-layout'),
      doc = await PDFDocument.create();
    for (let i = 0; i < Number(o.count || 1); i++) {
      checkCancelled(ctx);
      doc.addPage(sheetSize(o));
      ctx.progress({
        stage: 'Creating blank pages',
        completed: i + 1,
        total: Number(o.count || 1),
      });
    }
    return [{ name: 'blank-document.pdf', bytes: await doc.save(), mime: 'application/pdf' }];
  }
  if (!inputs.length) throw new Error('Select compatible files in the tray first.');
  if (operation === 'add-image') {
    const pdfs = inputs.filter((f) => f.mime === 'application/pdf'),
      images = inputs.filter((f) => ['image/png', 'image/jpeg'].includes(f.mime || ''));
    if (pdfs.length !== 1 || images.length !== 1 || inputs.length !== 2)
      throw new Error('Select exactly one PDF and one PNG or JPEG in the file tray.');
    const doc = await PDFDocument.load(pdfs[0].bytes, { updateMetadata: false });
    await (
      await import('./pdf-annotations')
    ).annotatePdf(operation, doc, o, ctx, pdfs[0].name, images[0]);
    return [
      {
        name: outputName(pdfs[0].name, operation, 'pdf'),
        bytes: await doc.save(),
        mime: 'application/pdf',
        summary:
          'Image placed over selected pages. Review its position before sharing; this is an overlay, not redaction.',
      },
    ];
  }
  const results: EngineOutput[] = [];
  for (const file of inputs) {
    checkCancelled(ctx);
    if (['csv-pdf', 'json-pdf', 'markdown-pdf'].includes(operation)) {
      results.push(await (await import('./pdf-reports')).dataPdf(operation, file, o, ctx));
      continue;
    }
    if (['word-count', 'pdf-json', 'pdf-markdown', 'pdf-html'].includes(operation)) {
      results.push(await (await import('./pdf-reports')).extractReport(operation, file, o, ctx));
      continue;
    }
    if (operation === 'cover-sheet') {
      results.push(await (await import('./pdf-business')).addCoverSheet(file, o, ctx));
      continue;
    }
    if (['raster-compress', 'grayscale'].includes(operation)) {
      results.push(await (await import('./pdf-raster')).rasterPdf(operation, file, o, ctx));
      continue;
    }
    let doc: PDFDocument;
    try {
      doc = await PDFDocument.load(file.bytes, { updateMetadata: false });
    } catch {
      throw new Error(
        `${file.name}: choose a valid unencrypted PDF. Unlock encrypted files with the local Python toolkit first.`,
      );
    }
    let result = doc,
      summary = '';
    if (operation === 'extract-links') {
      const report = (await import('./pdf-annotations')).linkReport(doc),
        text = JSON.stringify({ source: file.name, ...report }, null, 2);
      results.push({
        name: outputName(file.name, operation, 'json'),
        bytes: encode(text),
        mime: 'application/json',
        summary: text,
      });
      continue;
    }
    if (layouts.includes(operation)) {
      result = await (await import('./pdf-layout')).layoutPdf(operation, doc, o, ctx);
      summary =
        operation === 'crop'
          ? 'CropBox changed. Content outside the crop still exists in the PDF; cropping is not redaction.'
          : operation === 'organize'
            ? 'Page content reordered. Document-level bookmarks and form fields are not preserved. Page annotations may be copied, but internal destinations need review. Flatten filled forms before organizing.'
            : ['nup', 'booklet'].includes(operation)
              ? 'Page graphics preserved. Document-level bookmarks, form fields and interactive annotations are not preserved. Flatten filled forms before making a print layout. ' +
                (operation === 'booklet'
                  ? 'Pages padded to a multiple of four and imposed for booklet folding. Print duplex with the correct short-edge flip for your printer.'
                  : '')
              : 'Blank pages inserted; existing pages are retained.';
    } else if (annotations.includes(operation)) {
      const status = await (
        await import('./pdf-annotations')
      ).annotatePdf(operation, doc, o, ctx, file.name);
      summary =
        operation === 'remove-annotations'
          ? `${status.removed} non-form annotations removed. Form widgets retained. This does not redact page text or remove other active content.`
          : operation === 'create-form'
            ? 'Interactive text, checkbox and dropdown fields created. Reopen with Fill PDF forms to use them. XFA, radio groups, certified signatures and automatic field detection are not included.'
            : operation === 'highlight'
              ? 'Visible highlight added. Highlighting does not remove or redact underlying content.'
              : 'Changes added to the selected pages. Existing digital signatures may be invalidated by editing.';
    } else throw new Error('Unsupported PDF operation.');
    checkCancelled(ctx);
    results.push({
      name: outputName(file.name, operation, 'pdf'),
      bytes: await result.save(),
      mime: 'application/pdf',
      summary,
    });
  }
  return results;
}
