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

export type InputFile = { name: string; bytes: Uint8Array };
export type ResultFile = { name: string; bytes: Uint8Array; mime: string; summary?: string };
export type InvoiceItem = { description: string; quantity: number; price: number };
export type Options = {
  pages: string;
  angle: number;
  chunk: number;
  text: string;
  prefix: string;
  start: number;
  padding: number;
  fontSize: number;
  opacity: number;
  pageSize: 'A4' | 'Letter' | 'Original';
  format: 'png' | 'jpeg';
  scale: number;
  title: string;
  author: string;
  subject: string;
  clearMetadata: boolean;
  position: 'left' | 'center' | 'right';
  signature?: Uint8Array;
  signaturePage: number;
  signatureWidth: number;
  signatureX: number;
  signatureY: number;
  fields: Record<string, string | boolean>;
  business: string;
  customer: string;
  invoiceNumber: string;
  issueDate: string;
  dueDate: string;
  currency: string;
  tax: number;
  notes: string;
  items: InvoiceItem[];
};
export const defaults: Options = {
  pages: '',
  angle: 90,
  chunk: 1,
  text: 'CONFIDENTIAL',
  prefix: '',
  start: 1,
  padding: 6,
  fontSize: 36,
  opacity: 0.18,
  pageSize: 'A4',
  format: 'png',
  scale: 1.5,
  title: '',
  author: '',
  subject: '',
  clearMetadata: false,
  position: 'center',
  signaturePage: 1,
  signatureWidth: 140,
  signatureX: 40,
  signatureY: 40,
  fields: {},
  business: '',
  customer: '',
  invoiceNumber: 'INV-001',
  issueDate: '',
  dueDate: '',
  currency: 'USD',
  tax: 0,
  notes: 'Thank you for your business.',
  items: [{ description: '', quantity: 1, price: 0 }],
};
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
): Promise<PDFDocument> {
  if (!text.trim()) throw new Error('Enter some text to create a PDF.');
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.TimesRoman);
  const [w, h] = sizeOf(size);
  let page = doc.addPage([w, h]),
    y = h - 60;
  for (const line of wrap(text, font, 12, w - 100)) {
    if (y < 55) {
      page = doc.addPage([w, h]);
      y = h - 60;
    }
    page.drawText(line, { x: 50, y, font, size: 12, color: rgb(0.15, 0.18, 0.17) });
    y -= 18;
  }
  return doc;
}
export function invoiceTotals(items: InvoiceItem[], tax: number) {
  if (!items.length || items.length > 100 || !Number.isFinite(tax) || tax < 0 || tax > 100)
    throw new Error('Add 1–100 invoice items and a tax rate between 0 and 100.');
  let cents = 0;
  for (const item of items) {
    if (
      !Number.isFinite(item.price) ||
      !Number.isFinite(item.quantity) ||
      item.price < 0 ||
      item.quantity <= 0
    )
      throw new Error('Invoice quantities must be positive and prices cannot be negative.');
    cents += Math.round(item.quantity * item.price * 100);
  }
  if (!Number.isSafeInteger(cents) || cents > 1e12) throw new Error('Invoice total is too large.');
  const taxCents = Math.round((cents * tax) / 100);
  return { subtotal: cents / 100, tax: taxCents / 100, total: (cents + taxCents) / 100 };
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
    return [await pdfResult(await createTextPdf(o.text, o.pageSize), 'document')];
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
      doc
        .addPage([w, h])
        .drawImage(image, {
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
        target
          .addPage([w, h])
          .drawPage(embedded, {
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
      const font = await doc.embedFont(StandardFonts.Helvetica);
      for (const [index, i] of selected.entries()) {
        const page = doc.getPage(i),
          visual = visualPage(page),
          { width, height } = visual;
        const label =
          id === 'watermark'
            ? o.text
            : `${o.prefix}${id === 'bates' ? String(o.start + batesOffset + index).padStart(o.padding, '0') : o.start + index}`;
        if (!label.trim()) throw new Error('Enter watermark text.');
        ensureText(label, font);
        const fontSize = id === 'watermark' ? o.fontSize : 10;
        if (
          !Number.isFinite(fontSize) ||
          fontSize < 6 ||
          fontSize > 120 ||
          o.opacity < 0 ||
          o.opacity > 1
        )
          throw new Error('Use a font size of 6–120 and opacity between 0 and 1.');
        const size = Math.min(
          fontSize,
          (width - 40) / Math.max(1, font.widthOfTextAtSize(label, 1)),
        );
        const tw = font.widthOfTextAtSize(label, size);
        const x =
          o.position === 'left' ? 24 : o.position === 'right' ? width - tw - 24 : (width - tw) / 2;
        page.drawText(label, {
          ...visual.point(
            id === 'watermark' ? (width - tw * Math.cos(Math.PI / 6)) / 2 : x,
            id === 'watermark' ? height / 2 - tw / 4 : 24,
          ),
          size,
          font,
          rotate: degrees(visual.rotation + (id === 'watermark' ? 30 : 0)),
          color: rgb(0.15, 0.29, 0.25),
          opacity: id === 'watermark' ? o.opacity : 1,
        });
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
      if (!Number.isInteger(o.signaturePage) || o.signaturePage < 1 || o.signaturePage > total)
        throw new Error(`Choose a signature page between 1 and ${total}.`);
      const image =
        o.signature[0] === 0x89 ? await doc.embedPng(o.signature) : await doc.embedJpg(o.signature);
      const page = doc.getPage(o.signaturePage - 1),
        visual = visualPage(page),
        { width, height } = visual;
      const iw = o.signatureWidth,
        ih = (iw * image.height) / image.width;
      if (
        ![iw, o.signatureX, o.signatureY].every(Number.isFinite) ||
        iw <= 0 ||
        o.signatureX < 0 ||
        o.signatureY < 0 ||
        o.signatureX + iw > width ||
        o.signatureY + ih > height
      )
        throw new Error('The signature must fit inside the page. Adjust its width and position.');
      page.drawImage(image, {
        ...visual.point(o.signatureX, o.signatureY),
        width: iw,
        height: ih,
        rotate: degrees(visual.rotation),
      });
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
