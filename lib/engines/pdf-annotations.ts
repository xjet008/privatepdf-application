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
  const fontLookup: Record<string, StandardFonts> = {
    Helvetica: StandardFonts.Helvetica,
    'Helvetica-Bold': StandardFonts.HelveticaBold,
    TimesRoman: StandardFonts.TimesRoman,
    'TimesRoman-Bold': StandardFonts.TimesRomanBold,
    Courier: StandardFonts.Courier,
    'Courier-Bold': StandardFonts.CourierBold,
  };
  const font = await doc.embedFont(fontLookup[String(o.font || 'Helvetica')] || StandardFonts.Helvetica);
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
      const today = new Date().toLocaleDateString('en-CA');
      const tokens = (value: unknown) =>
        String(value || '').replace(/\{(page|pages|file|date)\}/g, (_, key: string) =>
          key === 'page'
            ? String(index + 1)
            : key === 'pages'
              ? String(doc.getPageCount())
              : key === 'date'
                ? today
                : filename,
        );
      const margin = Number(o.margin || 24);
      const headerText = tokens(o.header);
      const footerText = tokens(o.footer);
      for (const [text, top, isHeader] of [
        [headerText, margin, true],
        [footerText, frame.height - margin - size, false],
      ] as [string, number, boolean][]) {
        if (!text) continue;
        const width = font.widthOfTextAtSize(supportedText(font, text), size);
        const left =
          o.align === 'left'
            ? margin
            : o.align === 'right'
              ? frame.width - margin - width
              : (frame.width - width) / 2;
        drawText(page, font, text, left, top, size, color);
        if (o.showRule) {
          const ruleTop = isHeader ? top + size + 6 : top - 6;
          const ruleRect = visualRectangle(page, margin, ruleTop, Math.max(10, frame.width - margin * 2), 0.75);
          page.drawRectangle({ ...ruleRect, color, opacity: 0.35 });
        }
      }
    } else if (operation === 'stamp') {
      const baseLabel = String(o.customText || '').trim() || String(o.stamp || 'APPROVED');
      const text = baseLabel + (o.reference ? ' · ' + String(o.reference) : '');
      supportedText(font, text);
      const stampW = font.widthOfTextAtSize(text, size) + 20;
      const stampH = size + 16;
      const opacity = Number(o.opacity ?? 0.85);
      const angleDeg = Number.isFinite(Number(o.angle)) ? Number(o.angle) : 0;
      const placement = String(o.placement || 'custom');
      const style = String(o.style || 'boxed');
      const pad = 34;

      const drawStampAt = (leftPos: number, topPos: number) => {
        const clampedLeft = Math.max(8, Math.min(frame.width - stampW - 8, leftPos));
        const clampedTop = Math.max(8, Math.min(frame.height - stampH - 8, topPos));
        const b = visualRectangle(page, clampedLeft, clampedTop, stampW, stampH);
        if (style === 'filled') {
          page.drawRectangle({ ...b, color, opacity: opacity * 0.14 });
          page.drawRectangle({ ...b, borderColor: color, borderWidth: 1.5, opacity });
        } else if (style === 'double-border') {
          page.drawRectangle({ ...b, borderColor: color, borderWidth: 2, opacity });
          const inner = visualRectangle(page, clampedLeft + 3, clampedTop + 3, stampW - 6, stampH - 6);
          page.drawRectangle({ ...inner, borderColor: color, borderWidth: 0.75, opacity });
        } else if (style !== 'plain') {
          page.drawRectangle({ ...b, borderColor: color, borderWidth: 1.5, opacity });
        }
        const pt = frame.point(clampedLeft + 10, clampedTop + size + 5);
        page.drawText(text, {
          ...pt,
          font,
          size,
          color,
          opacity,
          rotate: degrees(frame.rotation + angleDeg),
        });
      };

      if (placement === 'top-right') drawStampAt(frame.width - stampW - pad, pad);
      else if (placement === 'top-left') drawStampAt(pad, pad);
      else if (placement === 'bottom-right') drawStampAt(frame.width - stampW - pad, frame.height - stampH - pad);
      else if (placement === 'bottom-left') drawStampAt(pad, frame.height - stampH - pad);
      else if (placement === 'center') drawStampAt((frame.width - stampW) / 2, (frame.height - stampH) / 2);
      else if (placement === 'grid-2x2') {
        for (let r = 0; r < 2; r++) {
          for (let c = 0; c < 2; c++) {
            drawStampAt(pad + ((frame.width - pad * 2 - stampW) * c), pad + ((frame.height - pad * 2 - stampH) * r));
          }
        }
      } else if (placement === 'diagonal-repeat') {
        for (let r = 0; r < 3; r++) {
          for (let c = 0; c < 2; c++) {
            const lx = pad + ((frame.width - pad * 2 - stampW) * (c + (r % 2 === 1 ? 0.35 : 0))) / 1.35;
            const ty = pad + ((frame.height - pad * 2 - stampH) * r) / 2;
            drawStampAt(lx, ty);
          }
        }
      } else {
        drawStampAt(Number(o.left ?? 36), Number(o.top ?? 36));
      }
    } else if (operation === 'add-text') {
      const lines = String(o.text || '').split(/\r?\n/);
      if (!lines.some((x) => x.trim()) || lines.length > 100 || String(o.text).length > 10000)
        throw new Error('Enter 1–100 lines of text, up to 10,000 characters.');
      const align = String(o.align || 'left');
      const angleDeg = Number.isFinite(Number(o.angle)) ? Number(o.angle) : 0;
      const lineGap = Math.max(1, Math.min(2.5, Number(o.lineHeight || 1.3)));
      const baseLeft = Number(o.left ?? 36);
      const baseTop = Number(o.top ?? 36);
      const opacity = Number(o.opacity ?? 1);
      lines.forEach((line, i) => {
        if (!line) return;
        supportedText(font, line);
        const lw = font.widthOfTextAtSize(line, size);
        const x =
          align === 'center'
            ? Math.max(8, (frame.width - lw) / 2)
            : align === 'right'
              ? Math.max(8, frame.width - baseLeft - lw)
              : baseLeft;
        const y = baseTop + i * size * lineGap;
        const p = frame.point(x, y + size);
        page.drawText(line, {
          ...p,
          font,
          size,
          color,
          opacity,
          rotate: degrees(frame.rotation + angleDeg),
        });
      });
    } else {
      const left = Number(o.left ?? 36),
        top = Number(o.top ?? 36),
        width = Number(o.width ?? 180),
        height = Number(o.height ?? 40);
      const b = visualRectangle(page, left, top, width, height);
      if (operation === 'highlight') {
        const style = String(o.style || 'solid');
        const op = Number(o.opacity ?? 0.3);
        if (style === 'underline') {
          const lineH = Math.max(2, Math.min(6, height * 0.15));
          const u = visualRectangle(page, left, top + height - lineH, width, lineH);
          page.drawRectangle({ ...u, color, opacity: Math.min(1, Math.max(op, 0.7)) });
        } else if (style === 'strikethrough') {
          const lineH = Math.max(1.5, Math.min(4, height * 0.1));
          const s = visualRectangle(page, left, top + (height - lineH) / 2, width, lineH);
          page.drawRectangle({ ...s, color, opacity: Math.min(1, Math.max(op, 0.75)) });
        } else if (style === 'callout-box') {
          page.drawRectangle({ ...b, color, opacity: op });
          page.drawRectangle({ ...b, borderColor: color, borderWidth: 1.5, borderOpacity: Math.min(1, op + 0.45) });
        } else {
          page.drawRectangle({ ...b, color, opacity: op });
        }
      } else if (operation === 'add-links') {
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
        const placement = String(o.placement || 'custom');
        const pad = 36;
        const targetLeft =
          placement === 'top-left' || placement === 'bottom-left'
            ? pad
            : placement === 'top-right' || placement === 'bottom-right'
              ? Math.max(pad, frame.width - pad - fit.width)
              : placement === 'center'
                ? (frame.width - fit.width) / 2
                : left + (width - fit.width) / 2;
        const targetTop =
          placement === 'top-left' || placement === 'top-right'
            ? pad
            : placement === 'bottom-left' || placement === 'bottom-right'
              ? Math.max(pad, frame.height - pad - fit.height)
              : placement === 'center'
                ? (frame.height - fit.height) / 2
                : top + (height - fit.height) / 2;
        const angleDeg = Number.isFinite(Number(o.angle)) ? Number(o.angle) : 0;
        const p = frame.point(targetLeft, targetTop + fit.height);
        page.drawImage(embedded, {
          ...p,
          ...fit,
          rotate: degrees(frame.rotation + angleDeg),
          opacity: Number(o.opacity ?? 1),
        });
        if (o.showBorder) {
          const imgBox = visualRectangle(page, targetLeft, targetTop, fit.width, fit.height);
          page.drawRectangle({ ...imgBox, borderColor: color, borderWidth: 1.2, opacity: Number(o.opacity ?? 1) });
        }
      } else throw new Error('Unsupported PDF annotation operation.');
    }
    ctx.progress({ stage: 'Updating PDF pages', completed: n + 1, total: selected.length });
  }
  return { removed };
}
