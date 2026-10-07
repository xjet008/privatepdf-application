import {
  PDFDocument,
  PDFName,
  PDFDict,
  PDFString,
  PDFHexString,
  StandardFonts,
  degrees,
  rgb,
  type PDFPage,
  type PDFFont,
} from 'pdf-lib';
import { parsePages } from '../pdf-engine';
import { pageFrame, visualRectangle } from './pdf-layout';
import { inspectMetadata } from './metadata';
import { readFormFields } from '../platform/pdf-edit-model';
import {
  checkCancelled,
  type EngineInput,
  type Settings,
  type EngineContext,
} from '../platform/types';
export function pdfColor(value: unknown) {
  let text = String(value || '#1f3a33');
  if (/^#[0-9a-f]{3}$/i.test(text))
    text =
      '#' +
      text
        .slice(1)
        .split('')
        .map((x) => x + x)
        .join('');
  if (!/^#[0-9a-f]{6}$/i.test(text)) throw new Error('Use a color such as #1f3a33.');
  return rgb(
    parseInt(text.slice(1, 3), 16) / 255,
    parseInt(text.slice(3, 5), 16) / 255,
    parseInt(text.slice(5, 7), 16) / 255,
  );
}
export function supportedText(font: PDFFont, text: string) {
  try {
    font.encodeText(text);
  } catch {
    throw new Error(
      'This PDF writer supports Latin characters. Remove unsupported symbols or use a text export for other scripts.',
    );
  }
  return text;
}
export function safeLink(value: unknown) {
  let url: URL;
  try {
    url = new URL(String(value));
  } catch {
    throw new Error('Enter an absolute https://, http:// or mailto: link.');
  }
  if (!['https:', 'http:', 'mailto:'].includes(url.protocol))
    throw new Error('Only web and email links are supported.');
  return url.href;
}
function drawText(
  page: PDFPage,
  font: PDFFont,
  text: string,
  left: number,
  top: number,
  size: number,
  color: ReturnType<typeof rgb>,
  opacity = 1,
) {
  supportedText(font, text);
  const f = pageFrame(page),
    p = f.point(left, top + size);
  if (
    left < 0 ||
    top < 0 ||
    left + font.widthOfTextAtSize(text, size) > f.width ||
    top + size > f.height
  )
    throw new Error('The text does not fit inside the page. Reduce its size or move it inward.');
  page.drawText(text, { ...p, font, size, color, opacity, rotate: degrees(f.rotation) });
}
export function linkReport(doc: PDFDocument) {
  const links: Record<string, unknown>[] = [];
  for (const [index, page] of doc.getPages().entries()) {
    const annots = page.node.Annots();
    if (!annots) continue;
    for (let i = 0; i < annots.size(); i++) {
      try {
        const dict = annots.lookup(i, PDFDict);
        if (dict.get(PDFName.of('Subtype'))?.toString() !== '/Link') continue;
        const action = dict.lookupMaybe(PDFName.of('A'), PDFDict);
        const uri = action?.lookup(PDFName.of('URI'));
        if (uri instanceof PDFString || uri instanceof PDFHexString)
          links.push({
            page: index + 1,
            type: 'URI',
            url: uri.decodeText(),
            rectangle: dict.get(PDFName.of('Rect'))?.toString(),
          });
        else
          links.push({
            page: index + 1,
            type: dict.has(PDFName.of('Dest'))
              ? 'Internal destination'
              : action?.get(PDFName.of('S'))?.toString() || 'Unsupported link action',
          });
      } catch {
        links.push({ page: index + 1, type: 'Unreadable annotation' });
      }
    }
  }
  return {
    links,
    count: links.length,
    note: 'Annotation links only. URLs appearing as plain page text are not treated as links. Reported URLs are never opened.',
  };
}
export async function annotatePdf(
  operation: string,
  doc: PDFDocument,
  o: Settings,
  ctx: EngineContext,
  filename: string,
  image?: EngineInput,
) {
  const font = await doc.embedFont(
    o.font === 'TimesRoman'
      ? StandardFonts.TimesRoman
      : o.font === 'Courier'
        ? StandardFonts.Courier
        : StandardFonts.Helvetica,
  );
  const color = pdfColor(o.color),
    size = Number(o.fontSize || 14);
  if (operation === 'create-form') {
    const fields = readFormFields(String(o.fields || '')),
      form = doc.getForm();
    if (form.hasXFA())
      throw new Error('XFA forms are unsupported. Use a standard PDF without an XFA form.');
    for (const [i, f] of fields.entries()) {
      checkCancelled(ctx);
      if (f.page > doc.getPageCount()) throw new Error(`Field ${f.name} refers to a missing page.`);
      if (form.getFieldMaybe(f.name))
        throw new Error(`A field named ${f.name} already exists. Choose a different name.`);
      const page = doc.getPage(f.page - 1);
      if (pageFrame(page).rotation !== 0)
        throw new Error(
          'Interactive field creation currently requires upright pages with a 0° rotation.',
        );
      const b = visualRectangle(page, f.left, f.top, f.width, f.height);
      const appearance = {
        ...b,
        borderWidth: 1,
        borderColor: rgb(0.5, 0.55, 0.52),
        backgroundColor: rgb(1, 1, 1),
        textColor: color,
        font,
      };
      if (f.type === 'text') {
        const field = form.createTextField(f.name);
        if (f.value.includes('\n')) field.enableMultiline();
        field.setText(supportedText(font, f.value));
        if (f.required) field.enableRequired();
        field.addToPage(page, appearance);
        field.setFontSize(size);
      } else if (f.type === 'checkbox') {
        const field = form.createCheckBox(f.name);
        if (f.value === 'true') field.check();
        if (f.required) field.enableRequired();
        field.addToPage(page, appearance);
      } else {
        const values = f.options
          .split('\n')
          .map((x) => x.trim())
          .filter(Boolean);
        if (!values.length || values.length > 100 || new Set(values).size !== values.length)
          throw new Error(`Field ${f.name} needs 1–100 unique choices, one per line.`);
        values.forEach((x) => supportedText(font, x));
        const field = form.createDropdown(f.name);
        field.addOptions(values);
        if (f.value) {
          if (!values.includes(f.value))
            throw new Error(`The default for ${f.name} must be one of its choices.`);
          field.select(f.value);
        }
        if (f.required) field.enableRequired();
        field.addToPage(page, appearance);
        field.setFontSize(size);
      }
      ctx.progress({ stage: 'Creating form fields', completed: i + 1, total: fields.length });
    }
    form.updateFieldAppearances(font);
    return { removed: 0 };
  }
  let embedded: Awaited<ReturnType<PDFDocument['embedPng']>> | undefined;
  if (operation === 'add-image') {
    if (!image) throw new Error('Select one PDF and one PNG or JPEG in the file tray.');
    if (image.bytes.length > 10 * 1048576) throw new Error('Overlay images are limited to 10 MB.');
    const meta = inspectMetadata(image.bytes, image.name);
    const w = Number(meta.width),
      h = Number(meta.height);
    if (!w || !h || w * h > 24_000_000 || w > 16384 || h > 16384)
      throw new Error('Overlay image dimensions are invalid or exceed 24 megapixels.');
    if (meta.animation) throw new Error('Use a still PNG or JPEG for the overlay.');
    embedded =
      image.mime === 'image/jpeg'
        ? await doc.embedJpg(image.bytes)
        : await doc.embedPng(image.bytes);
  }
  const selected = parsePages(String(o.pages || ''), doc.getPageCount());
  let removed = 0;
  for (const [n, index] of selected.entries()) {
    checkCancelled(ctx);
    const page = doc.getPage(index),
      frame = pageFrame(page);
    if (operation === 'remove-annotations') {
      const annotations = page.node.Annots();
      if (annotations)
        for (let i = annotations.size() - 1; i >= 0; i--) {
          const annotation = annotations.lookup(i, PDFDict);
          // Widgets must remain attached to their AcroForm fields.
          if (annotation.get(PDFName.of('Subtype'))?.toString() === '/Widget') continue;
          annotations.remove(i);
          removed++;
        }
    } else if (operation === 'header-footer') {
      const tokens = (value: unknown) =>
        String(value || '').replace(/\{(page|pages|file)\}/g, (_, key: string) =>
          key === 'page'
            ? String(index + 1)
            : key === 'pages'
              ? String(doc.getPageCount())
              : filename,
        );
      for (const [text, top] of [
        [tokens(o.header), Number(o.margin || 24)],
        [tokens(o.footer), frame.height - Number(o.margin || 24) - size],
      ] as [string, number][]) {
        if (!text) continue;
        const width = font.widthOfTextAtSize(supportedText(font, text), size);
        const left =
          o.align === 'left'
            ? Number(o.margin || 24)
            : o.align === 'right'
              ? frame.width - Number(o.margin || 24) - width
              : (frame.width - width) / 2;
        drawText(page, font, text, left, top, size, color);
      }
    } else if (operation === 'stamp') {
      const text = String(o.stamp || 'APPROVED') + (o.reference ? ' · ' + String(o.reference) : ''),
        left = Number(o.left ?? 36),
        top = Number(o.top ?? 36);
      const width = font.widthOfTextAtSize(supportedText(font, text), size) + 16,
        height = size + 16;
      const b = visualRectangle(page, left, top, width, height);
      page.drawRectangle({
        ...b,
        borderColor: color,
        borderWidth: 1.5,
        opacity: Number(o.opacity ?? 1),
      });
      drawText(page, font, text, left + 8, top + 6, size, color, Number(o.opacity ?? 1));
    } else if (operation === 'add-text') {
      const lines = String(o.text || '').split(/\r?\n/);
      if (!lines.some((x) => x.trim()) || lines.length > 100 || String(o.text).length > 10000)
        throw new Error('Enter 1–100 lines of text, up to 10,000 characters.');
      lines.forEach((line, i) =>
        drawText(
          page,
          font,
          line,
          Number(o.left ?? 36),
          Number(o.top ?? 36) + i * size * 1.3,
          size,
          color,
          Number(o.opacity ?? 1),
        ),
      );
    } else {
      const left = Number(o.left ?? 36),
        top = Number(o.top ?? 36),
        width = Number(o.width ?? 180),
        height = Number(o.height ?? 40);
      const b = visualRectangle(page, left, top, width, height);
      if (operation === 'highlight')
        page.drawRectangle({ ...b, color, opacity: Number(o.opacity ?? 0.3) });
      else if (operation === 'add-links') {
        const url = safeLink(o.url);
        const annotation = doc.context.obj({
          Type: 'Annot',
          Subtype: 'Link',
          Rect: [b.x, b.y, b.x + b.width, b.y + b.height],
          Border: [0, 0, 0],
          A: { Type: 'Action', S: 'URI', URI: PDFString.of(url) },
        });
        page.node.addAnnot(doc.context.register(annotation));
        if (o.showBorder) page.drawRectangle({ ...b, borderColor: color, borderWidth: 1 });
      } else if (operation === 'add-image' && embedded) {
        const fit =
          o.fit === 'stretch'
            ? { width, height }
            : {
                width: Math.min(width / embedded.width, height / embedded.height) * embedded.width,
                height:
                  Math.min(width / embedded.width, height / embedded.height) * embedded.height,
              };
        const p = frame.point(left + (width - fit.width) / 2, top + (height + fit.height) / 2);
        page.drawImage(embedded, {
          ...p,
          ...fit,
          rotate: degrees(frame.rotation),
          opacity: Number(o.opacity ?? 1),
        });
      } else throw new Error('Unsupported PDF annotation operation.');
    }
    ctx.progress({ stage: 'Updating PDF pages', completed: n + 1, total: selected.length });
  }
  return { removed };
}
