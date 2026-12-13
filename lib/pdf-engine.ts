import {
  PDFDocument,
  PDFName,
  PDFTextField,
  PDFCheckBox,
  PDFDropdown,
  PDFOptionList,
  StandardFonts,
  degrees,
  rgb,
  type PDFFont,
  type PDFPage,
} from 'pdf-lib';
import type { ToolId } from './catalog';

import {
  defaults,
  invoiceTotals,
  type Options,
  type InputFile,
  type ResultFile,
  type InvoiceItem,
} from './pdf-model';
export { defaults, invoiceTotals } from './pdf-model';
export type { Options, InputFile, ResultFile, InvoiceItem } from './pdf-model';
export function parsePages(value: string, total: number, duplicates = false): number[] {
  if (!Number.isInteger(total) || total < 1) throw new Error('The PDF has no pages.');
  if (!value.trim()) return Array.from({ length: total }, (_, i) => i);
  const pages: number[] = [];
  for (const raw of value.split(',')) {
    const part = raw.trim();
    if (!/^\d+(\s*-\s*\d+)?$/.test(part))
      throw new Error('Use page numbers or ranges, such as 1, 3-5.');
    const [start, finish = start] = part.split('-').map(Number);
    if (start < 1 || finish > total || finish < start)
      throw new Error(`Page ranges must be between 1 and ${total}, in ascending order.`);
    for (let p = start; p <= finish; p++) {
      if (duplicates || !pages.includes(p - 1)) pages.push(p - 1);
      if (pages.length > 5000) throw new Error('A page sequence is limited to 5,000 pages.');
    }
  }
  return pages;
}
const sizeOf = (size: Options['pageSize']): [number, number] =>
  size === 'Letter' ? [612, 792] : [595.28, 841.89];
const cleanName = (name: string) =>
  name.replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N}._-]/gu, '_') || 'document';
function visualPage(page: PDFPage) {
  const { width: w, height: h } = page.getSize(),
    rotation = ((page.getRotation().angle % 360) + 360) % 360;
  return {
    width: rotation % 180 ? h : w,
    height: rotation % 180 ? w : h,
    rotation,
    point: (x: number, y: number) =>
      rotation === 90
        ? { x: w - y, y: x }
        : rotation === 180
          ? { x: w - x, y: h - y }
          : rotation === 270
            ? { x: y, y: h - x }
            : { x, y },
  };
}
export const pdfResult = async (
  doc: PDFDocument,
  name: string,
  summary?: string,
): Promise<ResultFile> => ({
  name: `${name}.pdf`,
  bytes: await doc.save({ useObjectStreams: true }),
  mime: 'application/pdf',
  summary,
});
export async function loadPdf(bytes: Uint8Array) {
  try {
    return await PDFDocument.load(bytes, { updateMetadata: false });
  } catch (error) {
    if (String(error).toLowerCase().includes('encrypt'))
      throw new Error(
        'This PDF is password protected. Unlock it in the local Python toolkit first.',
      );
    throw new Error('Unable to read this PDF. Check that the file is a valid, undamaged PDF.');
  }
}
export async function zipResults(
  results: ResultFile[],
  name = 'privatepdf-bundle.zip',
): Promise<ResultFile> {
  const JSZip = (await import('jszip')).default;
  const zip = new JSZip();
  results.forEach((result, index) =>
    zip.file(`${String(index + 1).padStart(3, '0')}_${result.name}`, result.bytes),
  );
  return { name, bytes: await zip.generateAsync({ type: 'uint8array' }), mime: 'application/zip' };
}
function ensureText(text: string, font: PDFFont) {
  try {
    font.encodeText(text.replace(/[\r\n\t]/g, ' '));
  } catch {
    throw new Error(
      'PDF text creation currently supports Latin characters. Use a PNG signature or image for other scripts.',
    );
  }
}
function wrap(text: string, font: PDFFont, size: number, width: number) {
  ensureText(text, font);
  const lines: string[] = [];
  for (const paragraph of text.replace(/\r/g, '').replace(/\t/g, '    ').split('\n')) {
    let line = '';
    for (const character of paragraph) {
      if (font.widthOfTextAtSize(line + character, size) > width && line) {
        lines.push(line);
        line = '';
      }
      line += character;
    }
    lines.push(line);
  }
  return lines;
}
export async function createTextPdf(
  text: string,
  size: Options['pageSize'] = 'A4',
  opts?: Partial<Options>,
): Promise<PDFDocument> {
  if (!text.trim()) throw new Error('Enter some text to create a PDF.');
  const doc = await PDFDocument.create();
  const fontChoice = opts?.textFont || 'serif';
  const font = await doc.embedFont(
    fontChoice === 'sans'
      ? StandardFonts.Helvetica
      : fontChoice === 'mono'
        ? StandardFonts.Courier
        : StandardFonts.TimesRoman,
  );
  const titleFont = await doc.embedFont(
    fontChoice === 'sans'
      ? StandardFonts.HelveticaBold
      : fontChoice === 'mono'
        ? StandardFonts.CourierBold
        : StandardFonts.TimesRomanBold,
  );
  const fontSize = Math.max(8, Math.min(24, Number(opts?.textSize || 12)));
  const lineHeight = Math.max(1.1, Math.min(2.4, Number(opts?.textLineHeight || 1.5)));
  const margin = Math.max(24, Math.min(96, Number(opts?.textMargin || 54)));
  const [w, h] = sizeOf(size);
  let page = doc.addPage([w, h]),
    y = h - margin;
  const docTitle = (opts?.textTitle || '').trim();
  if (docTitle) {
    ensureText(docTitle, titleFont);
    page.drawText(docTitle, { x: margin, y, font: titleFont, size: fontSize + 7, color: rgb(0.13, 0.29, 0.24) });
    y -= fontSize + 14;
    page.drawRectangle({ x: margin, y, width: w - margin * 2, height: 0.75, color: rgb(0.75, 0.78, 0.75) });
    y -= 18;
    doc.setTitle(docTitle);
  }
  const step = fontSize * lineHeight;
  for (const line of wrap(text, font, fontSize, w - margin * 2)) {
    if (y < margin + 12) {
      page = doc.addPage([w, h]);
      y = h - margin;
    }
    page.drawText(line, { x: margin, y, font, size: fontSize, color: rgb(0.15, 0.18, 0.17) });
    y -= step;
  }
  if (opts?.textPageNumbers) {
    const pages = doc.getPages();
    pages.forEach((p, idx) => {
      const footer = `${idx + 1} / ${pages.length}`;
      const fw = font.widthOfTextAtSize(footer, 9);
      p.drawText(footer, { x: (w - fw) / 2, y: 24, font, size: 9, color: rgb(0.42, 0.48, 0.45) });
    });
  }
  return doc;
}
export async function createInvoice(o: Options): Promise<PDFDocument> {
  if (
    !o.business.trim() ||
    !o.customer.trim() ||
    !o.invoiceNumber.trim() ||
    o.items.some((i) => !i.description.trim())
  )
    throw new Error('Complete the business, customer, invoice number, and item descriptions.');
  const totals = invoiceTotals(o.items, o.tax);
  const money = (v: number) => `${o.currency} ${v.toFixed(2)}`;
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const heading = await doc.embedFont(StandardFonts.TimesRomanBold);
  const [w, h] = sizeOf(o.pageSize);
  let page = doc.addPage([w, h]),
    y = h - 55;
  const draw = (text: string, size = 11, x = 50, bold = false) => {
    const f = bold ? heading : font;
    for (const line of wrap(text, f, size, w - x - 50)) {
      if (y < 65) {
        page = doc.addPage([w, h]);
        y = h - 55;
      }
      page.drawText(line, { x, y, size, font: f, color: rgb(0.12, 0.24, 0.21) });
      y -= size + 7;
    }
  };
  draw('INVOICE', 32, 50, true);
  draw(o.invoiceNumber, 12);
  y -= 10;
  draw(`From: ${o.business}`);
  draw(`Bill to: ${o.customer}`);
  draw(`Issued: ${o.issueDate || 'Not specified'}    Due: ${o.dueDate || 'Not specified'}`);
  y -= 18;
  for (const [index, item] of o.items.entries()) {
    draw(`${index + 1}. ${item.description}`, 13, 50, true);
    draw(
      `${item.quantity} x ${money(item.price)}    Amount: ${money(Math.round(item.quantity * item.price * 100) / 100)}`,
    );
    y -= 8;
  }
  y -= 8;
  draw(`Subtotal: ${money(totals.subtotal)}`);
  draw(`Tax (${o.tax}%): ${money(totals.tax)}`);
  draw(`TOTAL DUE: ${money(totals.total)}`, 18, 50, true);
  y -= 15;
  if (o.notes.trim()) draw(o.notes);
  doc.setTitle(`Invoice ${o.invoiceNumber}`);
  doc.setAuthor(o.business);
  return doc;
}
export type FormField = {
  name: string;
  kind: 'text' | 'checkbox' | 'choice' | 'unsupported';
  options?: string[];
  value: string | boolean;
};
export async function inspectForms(bytes: Uint8Array): Promise<FormField[]> {
  const doc = await loadPdf(bytes);
  return doc
    .getForm()
    .getFields()
    .map((field) => {
      if (field instanceof PDFTextField)
        return { name: field.getName(), kind: 'text', value: field.getText() || '' };
      if (field instanceof PDFCheckBox)
        return { name: field.getName(), kind: 'checkbox', value: field.isChecked() };
      if (field instanceof PDFDropdown || field instanceof PDFOptionList)
        return {
          name: field.getName(),
          kind: 'choice',
          options: field.getOptions(),
          value: field.getSelected()[0] || '',
        };
      return { name: field.getName(), kind: 'unsupported', value: '' };
    });
}
export async function processPdf(
  id: ToolId,
  files: InputFile[],
  o: Options,
  progress: (message: string) => void = () => {},
): Promise<ResultFile[]> {
  progress('Reading your document…');
  if (id === 'invoice')
    return [await pdfResult(await createInvoice(o), cleanName(o.invoiceNumber))];
  if (id === 'text-pdf')
    return [await pdfResult(await createTextPdf(o.text, o.pageSize, o), o.textTitle ? cleanName(o.textTitle) : 'document')];
  if (!files.length) throw new Error('Choose a file first.');
  if (id === 'images') {
    const doc = await PDFDocument.create();
    for (const file of files) {
      progress(`Adding ${file.name}…`);
      const image =
        file.bytes[0] === 0x89 ? await doc.embedPng(file.bytes) : await doc.embedJpg(file.bytes);
      const [w, h] = o.pageSize === 'Original' ? [image.width, image.height] : sizeOf(o.pageSize);
      const margin = o.pageSize === 'Original' ? 0 : 24;
      const s = Math.min((w - margin * 2) / image.width, (h - margin * 2) / image.height);
      doc.addPage([w, h]).drawImage(image, {
        x: (w - image.width * s) / 2,
        y: (h - image.height * s) / 2,
        width: image.width * s,
        height: image.height * s,
      });
    }
    return [await pdfResult(doc, 'images')];
  }
  if (id === 'merge') {
    if (files.length < 2) throw new Error('Select at least two PDFs to merge.');
    const doc = await PDFDocument.create();
    for (const file of files) {
      progress(`Merging ${file.name}…`);
      const source = await loadPdf(file.bytes);
      for (const page of await doc.copyPages(source, source.getPageIndices())) doc.addPage(page);
    }
    return [await pdfResult(doc, 'merged')];
  }
  if (['text', 'word', 'pdf-images', 'compare'].includes(id)) {
    const { processRendered } = await import('./pdf-renderer');
    return processRendered(id, files, o, progress);
  }
  const outputs: ResultFile[] = [];
  let batesOffset = 0;
  for (const file of files) {
    progress(`Processing ${file.name}…`);
    const doc = await loadPdf(file.bytes);
    const base = cleanName(file.name),
      total = doc.getPageCount();
    const selected = parsePages(o.pages, total, id === 'reorder');
    if (id === 'split') {
      if (!Number.isInteger(o.chunk) || o.chunk < 1)
        throw new Error('Pages per part must be a positive whole number.');
      for (let i = 0; i < total; i += o.chunk) {
        const part = await PDFDocument.create();
        for (const page of await part.copyPages(
          doc,
          Array.from({ length: Math.min(o.chunk, total - i) }, (_, n) => i + n),
        ))
          part.addPage(page);
        outputs.push(
          await pdfResult(part, `${base}_pages_${i + 1}-${Math.min(i + o.chunk, total)}`),
        );
      }
      continue;
    }
    if (['extract', 'reorder', 'remove'].includes(id)) {
      if (id === 'remove' && !o.pages.trim())
        throw new Error('Enter the pages you want to remove.');
      const indices =
        id === 'remove' ? doc.getPageIndices().filter((i) => !selected.includes(i)) : selected;
      if (!indices.length) throw new Error('Keep at least one page in the document.');
      const target = await PDFDocument.create();
      for (const page of await target.copyPages(doc, indices)) target.addPage(page);
      outputs.push(await pdfResult(target, `${base}_${id}`));
      continue;
    }
    if (id === 'info') {
      const digest = await crypto.subtle.digest('SHA-256', Uint8Array.from(file.bytes).buffer);
      const report = {
        name: file.name,
        bytes: file.bytes.length,
        pages: total,
        title: doc.getTitle() || '',
        author: doc.getAuthor() || '',
        subject: doc.getSubject() || '',
        creator: doc.getCreator() || '',
        producer: doc.getProducer() || '',
        keywords: doc.getKeywords() || '',
        sha256: Array.from(new Uint8Array(digest), (x) => x.toString(16).padStart(2, '0')).join(''),
        sizes: doc
          .getPages()
          .map((p, i) => ({ page: i + 1, ...p.getSize(), rotation: p.getRotation().angle })),
      };
      const text = JSON.stringify(report, null, 2);
      outputs.push({
        name: `${base}_report.json`,
        bytes: new TextEncoder().encode(text),
        mime: 'application/json',
        summary: text,
      });
      continue;
    }
    if (id === 'resize') {
      const target = await PDFDocument.create(),
        [w, h] = sizeOf(o.pageSize);
      for (const original of doc.getPages()) {
        // Embedding raw pages does not apply their /Rotate flag; normalize it explicitly.
        const rotation = ((original.getRotation().angle % 360) + 360) % 360;
        const embedded = await target.embedPage(original);
        const rotated = rotation === 90 || rotation === 270;
        const ew = rotated ? embedded.height : embedded.width,
          eh = rotated ? embedded.width : embedded.height;
        const s = Math.min((w - 40) / ew, (h - 40) / eh);
        const x = (w - ew * s) / 2,
          y = (h - eh * s) / 2;
        target.addPage([w, h]).drawPage(embedded, {
          x: x + (rotation === 180 || rotation === 270 ? ew * s : 0),
          y: y + (rotation === 90 || rotation === 180 ? eh * s : 0),
          width: embedded.width * s,
          height: embedded.height * s,
          rotate: degrees(-rotation),
        });
      }
      outputs.push(await pdfResult(target, `${base}_resized`));
      continue;
    }
    if (id === 'rotate') {
      if (![90, 180, 270].includes(o.angle)) throw new Error('Choose 90, 180, or 270 degrees.');
      selected.forEach((i) => {
        const page = doc.getPage(i);
        page.setRotation(degrees((page.getRotation().angle + o.angle) % 360));
      });
    }
    if (['watermark', 'numbers', 'bates'].includes(id)) {
      if (
        !Number.isInteger(o.start) ||
        o.start < 0 ||
        !Number.isInteger(o.padding) ||
        o.padding < 1 ||
        o.padding > 12
      )
        throw new Error('Use a nonnegative whole starting number and 1–12 padding digits.');
      const fontMap = {
        sans: StandardFonts.Helvetica,
        'sans-bold': StandardFonts.HelveticaBold,
        serif: StandardFonts.TimesRoman,
        'serif-bold': StandardFonts.TimesRomanBold,
        'serif-italic': StandardFonts.TimesRomanItalic,
        mono: StandardFonts.CourierBold,
      } as const;
      const chosenStandardFont =
        id === 'watermark'
          ? fontMap[o.watermarkFont || 'sans-bold'] || StandardFonts.HelveticaBold
          : fontMap[o.numberFont || 'sans'] || StandardFonts.Helvetica;
      const font = await doc.embedFont(chosenStandardFont);
      const parseHexColor = (hex?: string) => {
        const clean = (hex || '').trim().replace(/^#/, '');
        if (/^[0-9a-fA-F]{6}$/.test(clean)) {
          return rgb(
            parseInt(clean.slice(0, 2), 16) / 255,
            parseInt(clean.slice(2, 4), 16) / 255,
            parseInt(clean.slice(4, 6), 16) / 255,
          );
        }
        return rgb(0.15, 0.29, 0.25);
      };
      const wmColor =
        id === 'watermark'
          ? parseHexColor(o.watermarkColor)
          : parseHexColor(o.numberColor);
      for (const [index, i] of selected.entries()) {
        const page = doc.getPage(i),
          visual = visualPage(page),
          { width, height } = visual;
        const numVal = o.start + index;
        const numFmt = o.numberFormat || 'plain';
        const formattedNum =
          id === 'bates'
            ? `${o.prefix}${String(o.start + batesOffset + index).padStart(o.padding, '0')}`
            : numFmt === 'of-total'
              ? `${o.prefix}${numVal} / ${selected.length}`
              : numFmt === 'page-of'
                ? `${o.prefix || 'Page '}${numVal} of ${selected.length}`
                : numFmt === 'dash'
                  ? `- ${o.prefix}${numVal} -`
                  : `${o.prefix}${numVal}`;
        const label = id === 'watermark' ? o.text : formattedNum;
        if (!label.trim()) throw new Error('Enter watermark text.');
        ensureText(label, font);
        const fontSize = id === 'watermark' ? o.fontSize : Math.max(6, Math.min(36, Number(o.numberSize || 10)));
        if (
          !Number.isFinite(fontSize) ||
          fontSize < 6 ||
          fontSize > 120 ||
          o.opacity < 0 ||
          o.opacity > 1
        )
          throw new Error('Use a font size of 6–120 and opacity between 0 and 1.');

        if (id !== 'watermark') {
          const size = Math.min(
            fontSize,
            (width - 40) / Math.max(1, font.widthOfTextAtSize(label, 1)),
          );
          const tw = font.widthOfTextAtSize(label, size);
          const x =
            o.position === 'left' ? 28 : o.position === 'right' ? width - tw - 28 : (width - tw) / 2;
          const y = o.numberPlacement === 'top' ? height - 28 - size : 24;
          page.drawText(label, {
            ...visual.point(x, y),
            size,
            font,
            rotate: degrees(visual.rotation),
            color: wmColor,
            opacity: 1,
          });
          continue;
        }

        const layout = o.watermarkLayout || 'single';
        const angleDeg = Number.isFinite(o.watermarkAngle)
          ? Math.max(-180, Math.min(180, o.watermarkAngle))
          : 30;
        const rad = (angleDeg * Math.PI) / 180;
        const spacingFactor = Number.isFinite(o.watermarkSpacing)
          ? Math.max(0.5, Math.min(2, o.watermarkSpacing / 100))
          : 1;
        const maxWidth = layout === 'single' ? width - 40 : width * 0.65;
        const size = Math.min(
          fontSize,
          maxWidth / Math.max(1, font.widthOfTextAtSize(label, 1)),
        );
        const tw = font.widthOfTextAtSize(label, size);
        const th = size * 0.72;

        const drawCentered = (cx: number, cy: number) => {
          const dx = (tw / 2) * Math.cos(rad) - (th / 2) * Math.sin(rad);
          const dy = (tw / 2) * Math.sin(rad) + (th / 2) * Math.cos(rad);
          page.drawText(label, {
            ...visual.point(cx - dx, cy - dy),
            size,
            font,
            rotate: degrees(visual.rotation + angleDeg),
            color: wmColor,
            opacity: o.opacity,
          });
        };

        if (layout === 'single') {
          drawCentered(width / 2, height / 2);
        } else if (layout === 'header-footer') {
          drawCentered(width / 2, height - Math.max(36, size * 1.4));
          drawCentered(width / 2, Math.max(36, size * 1.4));
        } else if (layout === 'diagonal-repeat') {
          const stepX = Math.max(tw + 48, width / 3) * spacingFactor;
          const stepY = Math.max(size * 3.2, height / 4.5) * spacingFactor;
          let rowIndex = 0;
          for (let cy = stepY * 0.5; cy < height + stepY * 0.25; cy += stepY) {
            const offsetX = rowIndex % 2 === 1 ? stepX * 0.5 : 0;
            for (let cx = stepX * 0.35 + offsetX; cx < width + stepX * 0.25; cx += stepX) {
              drawCentered(cx, cy);
            }
            rowIndex++;
          }
        } else {
          const rows =
            layout === 'grid-2x2'
              ? 2
              : layout === 'grid-3x3'
                ? 3
                : Math.max(1, Math.min(8, Math.round(o.watermarkRows || 3)));
          const cols =
            layout === 'grid-2x2'
              ? 2
              : layout === 'grid-3x3'
                ? 3
                : Math.max(1, Math.min(8, Math.round(o.watermarkCols || 2)));
          const padX = Math.min(width * 0.14, 56 * spacingFactor);
          const padY = Math.min(height * 0.14, 56 * spacingFactor);
          const usableW = Math.max(1, width - padX * 2);
          const usableH = Math.max(1, height - padY * 2);
          for (let r = 0; r < rows; r++) {
            const cy = rows === 1 ? height / 2 : padY + (usableH * (r + 0.5)) / rows;
            for (let c = 0; c < cols; c++) {
              const cx = cols === 1 ? width / 2 : padX + (usableW * (c + 0.5)) / cols;
              drawCentered(cx, cy);
            }
          }
        }
      }
      if (id === 'bates') batesOffset += selected.length;
    }
    if (id === 'metadata') {
      if (o.clearMetadata) {
        doc.catalog.delete(PDFName.of('Metadata'));
        doc.context.trailerInfo.Info = undefined;
      } else {
        doc.setTitle(o.title);
        doc.setAuthor(o.author);
        doc.setSubject(o.subject);
      }
    }
    if (id === 'forms' || id === 'flatten') {
      const form = doc.getForm();
      if (!form.getFields().length)
        throw new Error('No standard fillable fields were found in this PDF.');
      if (id === 'forms')
        for (const field of form.getFields()) {
          const value = o.fields[field.getName()];
          if (value === undefined) continue;
          if (field instanceof PDFTextField) field.setText(String(value));
          else if (field instanceof PDFCheckBox) {
            if (value) field.check();
            else field.uncheck();
          } else if (field instanceof PDFDropdown || field instanceof PDFOptionList) {
            if (value) field.select(String(value));
            else field.clear();
          }
        }
      form.updateFieldAppearances(await doc.embedFont(StandardFonts.Helvetica));
      if (id === 'flatten') form.flatten();
    }
    if (id === 'sign') {
      if (!o.signature) throw new Error('Add a PNG or JPEG signature image first.');
      const scope = o.signatureScope || 'single';
      const targetPages =
        scope === 'all'
          ? Array.from({ length: total }, (_, idx) => idx)
          : scope === 'last'
            ? [total - 1]
            : [o.signaturePage - 1];
      if (scope === 'single' && (!Number.isInteger(o.signaturePage) || o.signaturePage < 1 || o.signaturePage > total))
        throw new Error(`Choose a signature page between 1 and ${total}.`);
      const image =
        o.signature[0] === 0x89 ? await doc.embedPng(o.signature) : await doc.embedJpg(o.signature);
      const caption = (o.signatureCaption || '').trim();
      const captionFont = caption ? await doc.embedFont(StandardFonts.Helvetica) : null;
      if (caption && captionFont) ensureText(caption, captionFont);
      for (const pageIdx of targetPages) {
        const page = doc.getPage(pageIdx),
          visual = visualPage(page),
          { width, height } = visual;
        const iw = o.signatureWidth,
          ih = (iw * image.height) / image.width;
        const preset = o.signaturePreset || 'custom';
        const pad = 42;
        const sx =
          preset === 'bottom-right' || preset === 'top-right'
            ? Math.max(12, width - iw - pad)
            : preset === 'bottom-left'
              ? pad
              : preset === 'bottom-center'
                ? Math.max(12, (width - iw) / 2)
                : o.signatureX;
        const sy =
          preset === 'top-right'
            ? Math.max(12, height - ih - pad)
            : preset !== 'custom'
              ? pad + (caption ? 14 : 0)
              : o.signatureY;
        if (
          ![iw, sx, sy].every(Number.isFinite) ||
          iw <= 0 ||
          sx < 0 ||
          sy < 0 ||
          sx + iw > width ||
          sy + ih > height
        )
          throw new Error('The signature must fit inside the page. Adjust its width and position.');
        page.drawImage(image, {
          ...visual.point(sx, sy),
          width: iw,
          height: ih,
          rotate: degrees(visual.rotation),
        });
        if (caption && captionFont) {
          page.drawText(caption, {
            ...visual.point(sx, Math.max(10, sy - 13)),
            size: 9,
            font: captionFont,
            color: rgb(0.24, 0.3, 0.28),
            rotate: degrees(visual.rotation),
          });
        }
      }
    }
    const output = await pdfResult(doc, `${base}_${id}`);
    if (id === 'compress') {
      if (output.bytes.length >= file.bytes.length) {
        output.bytes = file.bytes;
        output.summary =
          'This file is already efficient. Your original bytes are preserved; no size reduction was possible.';
      } else
        output.summary = `Reduced size by ${Math.round((1 - output.bytes.length / file.bytes.length) * 100)}% without rasterizing page content.`;
    }
    outputs.push(output);
  }
  return outputs;
}
