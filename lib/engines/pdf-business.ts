import {
  PDFDocument,
  StandardFonts,
  rgb,
  degrees,
  PDFTextField,
  PDFCheckBox,
  PDFDropdown,
  PDFOptionList,
  PDFRadioGroup,
  type PDFPage,
  type PDFFont,
} from 'pdf-lib';
import { serializeCSV } from './data';
import {
  checkCancelled,
  encode,
  outputName,
  type EngineInput,
  type EngineOutput,
  type Settings,
  type EngineContext,
} from '../platform/types';

function asciiSafe(value: string): string {
  return value.replace(/[^\x20-\x7e\n]/g, '?');
}

function parseHexColor(value: unknown, fallback: ReturnType<typeof rgb>): ReturnType<typeof rgb> {
  let text = String(value || '').trim();
  if (/^#[0-9a-f]{3}$/i.test(text)) {
    text =
      '#' +
      text
        .slice(1)
        .split('')
        .map((c) => c + c)
        .join('');
  }
  if (!/^#[0-9a-f]{6}$/i.test(text)) return fallback;
  return rgb(
    parseInt(text.slice(1, 3), 16) / 255,
    parseInt(text.slice(3, 5), 16) / 255,
    parseInt(text.slice(5, 7), 16) / 255,
  );
}

function decodeImageDataUrl(
  dataUrl: string,
): { mime: 'image/png' | 'image/jpeg'; bytes: Uint8Array } | null {
  const match = /^data:(image\/(?:png|jpe?g));base64,([A-Za-z0-9+/=\s]+)$/i.exec(dataUrl.trim());
  if (!match) return null;
  const mime = match[1].toLowerCase() === 'image/png' ? 'image/png' : 'image/jpeg';
  const b64 = match[2].replace(/\s+/g, '');
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { mime, bytes };
}

function extractInitials(source: string): string {
  const words = asciiSafe(source)
    .replace(/[^A-Za-z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return 'PP';
}

async function drawBrandMark(
  doc: PDFDocument,
  page: PDFPage,
  o: Settings,
  box: { left: number; right: number; topY: number },
  accent: ReturnType<typeof rgb>,
  brass: ReturnType<typeof rgb>,
  serifBold: PDFFont,
  sansBold: PDFFont,
  initialsSource: string,
): Promise<number> {
  const rawLogo = String(o.logoDataUrl || '').trim();
  const preset = String(o.logoPreset || 'none');
  if (!rawLogo && preset === 'none') return 0;

  const size = Math.max(28, Math.min(120, Number(o.logoSize || 56)));
  const opacity = Math.max(0.2, Math.min(1, Number(o.logoOpacity ?? 1)));
  const position = String(o.logoPosition || 'top-left');
  const offsetX = Math.max(-40, Math.min(40, Number(o.logoOffsetX || 0)));
  const offsetY = Math.max(-40, Math.min(40, Number(o.logoOffsetY || 0)));
  const usableWidth = box.right - box.left;

  const anchorX = (markW: number) => {
    const base =
      position === 'top-center'
        ? box.left + (usableWidth - markW) / 2
        : position === 'top-right'
          ? box.right - markW
          : box.left;
    return Math.max(box.left - 24, Math.min(box.right - markW + 24, base + offsetX));
  };

  if (rawLogo) {
    const decoded = decodeImageDataUrl(rawLogo);
    if (decoded) {
      const embedded =
        decoded.mime === 'image/png'
          ? await doc.embedPng(decoded.bytes)
          : await doc.embedJpg(decoded.bytes);
      const maxW = Math.min(size * 2.4, usableWidth * 0.52);
      const scale = Math.min(maxW / embedded.width, size / embedded.height);
      const drawW = embedded.width * scale;
      const drawH = embedded.height * scale;
      const x = anchorX(drawW);
      const y = box.topY - drawH - offsetY;
      page.drawImage(embedded, { x, y, width: drawW, height: drawH, opacity });
      return drawH + 14;
    }
  }

  const initials = extractInitials(initialsSource);
  const x = anchorX(size);
  const y = box.topY - size - offsetY;
  const cx = x + size / 2;
  const cy = y + size / 2;
  const textSize = Math.max(10, Math.round(size * 0.34));
  const textW = serifBold.widthOfTextAtSize(initials, textSize);

  if (preset === 'monogram-seal') {
    const r = size / 2;
    page.drawCircle({
      x: cx,
      y: cy,
      size: r,
      color: accent,
      opacity: opacity * 0.12,
      borderColor: accent,
      borderWidth: 1.8,
      borderOpacity: opacity,
    });
    page.drawCircle({
      x: cx,
      y: cy,
      size: r - 4,
      borderColor: brass,
      borderWidth: 0.9,
      borderOpacity: opacity,
    });
    page.drawText(initials, {
      x: cx - textW / 2,
      y: cy - textSize * 0.34,
      size: textSize,
      font: serifBold,
      color: accent,
      opacity,
    });
  } else if (preset === 'crest-shield') {
    page.drawRectangle({
      x,
      y,
      width: size,
      height: size,
      color: accent,
      opacity: opacity * 0.92,
    });
    page.drawRectangle({
      x: x + 3.5,
      y: y + 3.5,
      width: size - 7,
      height: size - 7,
      borderColor: brass,
      borderWidth: 1,
      borderOpacity: opacity,
    });
    page.drawText(initials, {
      x: cx - textW / 2,
      y: cy - textSize * 0.34,
      size: textSize,
      font: serifBold,
      color: rgb(0.98, 0.97, 0.94),
      opacity,
    });
  } else if (preset === 'pillar-mark') {
    const barW = Math.max(4, size * 0.14);
    const gap = size * 0.08;
    for (let i = 0; i < 3; i++) {
      page.drawRectangle({
        x: x + i * (barW + gap),
        y: y + size * 0.16,
        width: barW,
        height: size * 0.68,
        color: accent,
        opacity,
      });
    }
    page.drawRectangle({
      x,
      y: y + size * 0.88,
      width: barW * 3 + gap * 2,
      height: Math.max(2.5, size * 0.08),
      color: brass,
      opacity,
    });
    page.drawRectangle({
      x,
      y: y + size * 0.06,
      width: barW * 3 + gap * 2,
      height: Math.max(2.5, size * 0.08),
      color: brass,
      opacity,
    });
    page.drawText(initials, {
      x: x + barW * 3 + gap * 2 + 8,
      y: cy - textSize * 0.32,
      size: textSize,
      font: sansBold,
      color: accent,
      opacity,
    });
  } else if (preset === 'corner-diamond') {
    const side = size * 0.68;
    const halfDiag = (side * Math.SQRT2) / 2;
    page.drawRectangle({
      x: cx,
      y: cy - halfDiag,
      width: side,
      height: side,
      rotate: degrees(45),
      color: accent,
      opacity: opacity * 0.12,
      borderColor: accent,
      borderWidth: 1.6,
      borderOpacity: opacity,
    });
    page.drawText(initials, {
      x: cx - textW / 2,
      y: cy - textSize * 0.34,
      size: textSize,
      font: serifBold,
      color: accent,
      opacity,
    });
  }

  return size + 14;
}

function wrapText(text: string, maxChars: number): string[] {
  const out: string[] = [];
  for (const para of asciiSafe(text).split(/\r?\n/)) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) {
      out.push('');
      continue;
    }
    let line = '';
    for (const word of words) {
      if (!line) line = word;
      else if (line.length + 1 + word.length <= maxChars) line += ' ' + word;
      else {
        out.push(line);
        line = word;
      }
    }
    if (line) out.push(line);
  }
  return out;
}

export async function extractFormData(
  inputs: EngineInput[],
  o: Settings,
  ctx: EngineContext,
): Promise<EngineOutput[]> {
  const records: Record<string, string>[] = [];
  const allKeys = new Set<string>(['file']);

  for (let i = 0; i < inputs.length; i++) {
    checkCancelled(ctx);
    const f = inputs[i];
    let doc: PDFDocument;
    try {
      doc = await PDFDocument.load(f.bytes, { updateMetadata: false });
    } catch {
      throw new Error(`${f.name}: unable to open PDF. Unlock encrypted files first.`);
    }
    const row: Record<string, string> = { file: f.name };
    const form = doc.getForm();
    for (const field of form.getFields()) {
      const name = field.getName();
      allKeys.add(name);
      if (field instanceof PDFTextField) row[name] = field.getText() || '';
      else if (field instanceof PDFCheckBox) row[name] = field.isChecked() ? 'Yes' : 'No';
      else if (field instanceof PDFDropdown) row[name] = field.getSelected().join('; ');
      else if (field instanceof PDFOptionList) row[name] = field.getSelected().join('; ');
      else if (field instanceof PDFRadioGroup) row[name] = field.getSelected() || '';
      else row[name] = '';
    }
    records.push(row);
    ctx.progress({
      stage: `Reading form fields (${i + 1}/${inputs.length})`,
      completed: i + 1,
      total: inputs.length,
    });
  }

  const format = String(o.format || 'csv');
  if (format === 'json') {
    const text = JSON.stringify({ count: records.length, records }, null, 2);
    return [
      {
        name: inputs.length === 1 ? outputName(inputs[0].name, 'form-data', 'json') : 'form-data.json',
        bytes: encode(text),
        mime: 'application/json',
        summary: text,
      },
    ];
  }

  const headers = Array.from(allKeys);
  const rows = [headers, ...records.map((r) => headers.map((h) => r[h] ?? ''))];
  const csv = serializeCSV(rows, ',', true);
  return [
    {
      name: inputs.length === 1 ? outputName(inputs[0].name, 'form-data', 'csv') : 'form-data.csv',
      bytes: encode(csv),
      mime: 'text/csv',
      summary: csv.slice(0, 50000),
    },
  ];
}

export async function addCoverSheet(
  file: EngineInput,
  o: Settings,
  ctx: EngineContext,
): Promise<EngineOutput> {
  checkCancelled(ctx);
  let src: PDFDocument;
  try {
    src = await PDFDocument.load(file.bytes, { updateMetadata: false });
  } catch {
    throw new Error(`${file.name}: choose a valid unencrypted PDF.`);
  }

  const out = await PDFDocument.create();
  const pageSize = String(o.pageSize || 'A4');
  const [width, height] = pageSize === 'Letter' ? [612, 792] : [595.28, 841.89];
  const cover = out.addPage([width, height]);
  const serif = await out.embedFont(StandardFonts.TimesRoman);
  const serifBold = await out.embedFont(StandardFonts.TimesRomanBold);
  const sans = await out.embedFont(StandardFonts.Helvetica);
  const sansBold = await out.embedFont(StandardFonts.HelveticaBold);

  const forest = parseHexColor(o.accentColor, rgb(0.129, 0.31, 0.251));
  const brass = rgb(0.502, 0.392, 0.235);
  const ink = rgb(0.145, 0.227, 0.2);
  const muted = rgb(0.35, 0.4, 0.36);
  const frameStyle = String(o.frameStyle || 'classic');
  const titleAlign = String(o.titleAlign || 'left');

  // Frame / stationery style
  if (frameStyle === 'classic') {
    cover.drawRectangle({
      x: 42,
      y: 42,
      width: width - 84,
      height: height - 84,
      borderColor: rgb(0.84, 0.85, 0.8),
      borderWidth: 1,
    });
    cover.drawRectangle({
      x: 42,
      y: height - 54,
      width: width - 84,
      height: 12,
      color: forest,
    });
  } else if (frameStyle === 'modern-bar') {
    cover.drawRectangle({
      x: 0,
      y: height - 22,
      width,
      height: 22,
      color: forest,
    });
    cover.drawRectangle({
      x: 0,
      y: 0,
      width: 14,
      height: height - 22,
      color: forest,
      opacity: 0.16,
    });
  } else {
    cover.drawLine({
      start: { x: 72, y: height - 52 },
      end: { x: width - 72, y: height - 52 },
      thickness: 2,
      color: forest,
    });
  }

  const brandHeight = await drawBrandMark(
    out,
    cover,
    o,
    { left: 72, right: width - 72, topY: height - 72 },
    forest,
    brass,
    serifBold,
    sansBold,
    String(o.preparedBy || o.title || 'PrivatePDF'),
  );

  const label = asciiSafe(String(o.label || 'DOCUMENT COVER SHEET')).toUpperCase();
  const labelY = height - 110 - brandHeight;
  const labelW = sansBold.widthOfTextAtSize(label, 10);
  cover.drawText(label, {
    x: titleAlign === 'center' ? (width - labelW) / 2 : 72,
    y: labelY,
    size: 10,
    font: sansBold,
    color: brass,
  });

  const title = asciiSafe(
    String(o.title || file.name.replace(/\.pdf$/i, '') || 'Untitled Document'),
  );
  let y = labelY - 42;
  for (const line of wrapText(title, 36).slice(0, 4)) {
    const lineW = serifBold.widthOfTextAtSize(line, 26);
    cover.drawText(line, {
      x: titleAlign === 'center' ? (width - lineW) / 2 : 72,
      y,
      size: 26,
      font: serifBold,
      color: ink,
    });
    y -= 34;
  }

  const subtitle = asciiSafe(String(o.subtitle || '').trim());
  if (subtitle) {
    y -= 6;
    for (const line of wrapText(subtitle, 62).slice(0, 3)) {
      const subW = serif.widthOfTextAtSize(line, 13);
      cover.drawText(line, {
        x: titleAlign === 'center' ? (width - subW) / 2 : 72,
        y,
        size: 13,
        font: serif,
        color: muted,
      });
      y -= 20;
    }
  }

  cover.drawLine({
    start: { x: 72, y: y - 16 },
    end: { x: width - 72, y: y - 16 },
    thickness: 1,
    color: brass,
  });

  const metaRows: [string, string][] = [
    ['Prepared For', String(o.preparedFor || '')],
    ['Prepared By', String(o.preparedBy || '')],
    ['Reference No.', String(o.reference || '')],
    ['Date', String(o.date || new Date().toLocaleDateString('en-CA'))],
    ['Source File', file.name],
    ['Attached Pages', String(src.getPageCount())],
  ].filter(([, v]) => v.trim().length > 0) as [string, string][];

  let metaY = y - 54;
  for (const [k, v] of metaRows) {
    cover.drawText(asciiSafe(k.toUpperCase()), {
      x: 72,
      y: metaY,
      size: 9,
      font: sansBold,
      color: muted,
    });
    cover.drawText(asciiSafe(v.slice(0, 80)), {
      x: 200,
      y: metaY,
      size: 11,
      font: sans,
      color: ink,
    });
    metaY -= 26;
  }

  const notes = asciiSafe(String(o.notes || '').trim());
  if (notes) {
    metaY -= 16;
    cover.drawText('NOTES', { x: 72, y: metaY, size: 9, font: sansBold, color: muted });
    metaY -= 18;
    for (const line of wrapText(notes, 72).slice(0, 8)) {
      cover.drawText(line, { x: 72, y: metaY, size: 10.5, font: sans, color: ink });
      metaY -= 16;
    }
  }

  if (o.confidential) {
    cover.drawText('CONFIDENTIAL — FOR INTENDED BUSINESS RECIPIENT ONLY', {
      x: 72,
      y: 70,
      size: 9,
      font: sansBold,
      color: brass,
    });
  }

  const copied = await out.copyPages(src, src.getPageIndices());
  copied.forEach((p) => out.addPage(p));
  ctx.progress({ stage: 'Cover sheet inserted', completed: 1, total: 1 });

  return {
    name: outputName(file.name, 'with-cover', 'pdf'),
    bytes: await out.save(),
    mime: 'application/pdf',
    summary: `Prepended business cover sheet (${pageSize}) to ${file.name} (${src.getPageCount() + 1} total pages).`,
  };
}

export async function generateBusinessDoc(
  o: Settings,
  ctx: EngineContext,
): Promise<EngineOutput> {
  checkCancelled(ctx);
  const docType = String(o.docType || 'Quote');
  const currency = asciiSafe(String(o.currency || 'USD').trim().toUpperCase() || 'USD');
  const taxRate = Number(o.taxRate || 0);
  const linesRaw = String(o.items || 'Consulting Services | 10 | 150.00')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const items = linesRaw.map((line) => {
    const [desc = 'Item', qtyStr = '1', priceStr = '0'] = line.split('|').map((s) => s.trim());
    const qty = Math.max(0, Number(qtyStr) || 0);
    const priceCents = Math.round((Number(priceStr) || 0) * 100);
    return {
      description: asciiSafe(desc),
      qty,
      priceCents,
      totalCents: Math.round(qty * priceCents),
    };
  });

  if (!items.length) throw new Error('Enter at least one line item (Description | Qty | Unit Price).');

  const subtotalCents = items.reduce((sum, item) => sum + item.totalCents, 0);
  const taxCents = Math.round((subtotalCents * taxRate) / 100);
  const grandTotalCents = subtotalCents + taxCents;
  const fmt = (cents: number) => `${currency} ${(cents / 100).toFixed(2)}`;

  const doc = await PDFDocument.create();
  const serifBold = await doc.embedFont(StandardFonts.TimesRomanBold);
  const sans = await doc.embedFont(StandardFonts.Helvetica);
  const sansBold = await doc.embedFont(StandardFonts.HelveticaBold);

  const forest = parseHexColor(o.accentColor, rgb(0.129, 0.31, 0.251));
  const brass = rgb(0.502, 0.392, 0.235);
  const ink = rgb(0.145, 0.227, 0.2);
  const muted = rgb(0.35, 0.4, 0.36);
  const lineCol = rgb(0.85, 0.86, 0.82);

  const width = 595.28;
  const height = 841.89;
  let page = doc.addPage([width, height]);

  // Top banner rule
  page.drawRectangle({ x: 48, y: height - 56, width: width - 96, height: 8, color: forest });

  const brandHeight = await drawBrandMark(
    doc,
    page,
    o,
    { left: 48, right: width - 48, topY: height - 68 },
    forest,
    brass,
    serifBold,
    sansBold,
    String(o.fromName || docType),
  );
  const shiftY = brandHeight > 0 ? Math.min(brandHeight, 92) : 0;

  page.drawText(asciiSafe(docType.toUpperCase()), {
    x: 48,
    y: height - 96 - shiftY,
    size: 24,
    font: serifBold,
    color: ink,
  });

  const refNum = asciiSafe(String(o.documentNumber || `${docType.slice(0, 2).toUpperCase()}-1001`));
  const issueDate = asciiSafe(String(o.issueDate || new Date().toLocaleDateString('en-CA')));
  const validUntil = asciiSafe(String(o.validUntil || 'Net 30'));

  page.drawText(`Reference: ${refNum}`, { x: 360, y: height - 84 - shiftY, size: 10, font: sansBold, color: ink });
  page.drawText(`Date: ${issueDate}`, { x: 360, y: height - 100 - shiftY, size: 9.5, font: sans, color: muted });
  page.drawText(`Terms / Valid: ${validUntil}`, {
    x: 360,
    y: height - 115 - shiftY,
    size: 9.5,
    font: sans,
    color: muted,
  });

  // From / To blocks
  const fromName = asciiSafe(String(o.fromName || 'Your Company Name'));
  const fromDetails = asciiSafe(String(o.fromDetails || ''));
  const toName = asciiSafe(String(o.toName || 'Client / Vendor Name'));
  const toDetails = asciiSafe(String(o.toDetails || ''));

  page.drawText('FROM', { x: 48, y: height - 150 - shiftY, size: 8.5, font: sansBold, color: brass });
  page.drawText(fromName, { x: 48, y: height - 166 - shiftY, size: 11, font: sansBold, color: ink });
  let fy = height - 181 - shiftY;
  for (const l of wrapText(fromDetails, 36).slice(0, 3)) {
    page.drawText(l, { x: 48, y: fy, size: 9.5, font: sans, color: muted });
    fy -= 14;
  }

  page.drawText('TO', { x: 310, y: height - 150 - shiftY, size: 8.5, font: sansBold, color: brass });
  page.drawText(toName, { x: 310, y: height - 166 - shiftY, size: 11, font: sansBold, color: ink });
  let ty = height - 181 - shiftY;
  for (const l of wrapText(toDetails, 36).slice(0, 3)) {
    page.drawText(l, { x: 310, y: ty, size: 9.5, font: sans, color: muted });
    ty -= 14;
  }

  // Table header
  let y = height - 245 - shiftY;
  const drawTableHeader = () => {
    page.drawRectangle({ x: 48, y: y - 6, width: width - 96, height: 22, color: rgb(0.92, 0.94, 0.91) });
    page.drawText('DESCRIPTION', { x: 56, y: y + 1, size: 8.5, font: sansBold, color: forest });
    page.drawText('QTY', { x: 345, y: y + 1, size: 8.5, font: sansBold, color: forest });
    page.drawText('UNIT PRICE', { x: 400, y: y + 1, size: 8.5, font: sansBold, color: forest });
    page.drawText('TOTAL', { x: 480, y: y + 1, size: 8.5, font: sansBold, color: forest });
    y -= 24;
  };
  drawTableHeader();

  for (const item of items) {
    if (y < 140) {
      page = doc.addPage([width, height]);
      y = height - 72;
      drawTableHeader();
    }
    page.drawText(item.description.slice(0, 48), { x: 56, y, size: 10, font: sans, color: ink });
    page.drawText(String(item.qty), { x: 345, y, size: 10, font: sans, color: ink });
    page.drawText(fmt(item.priceCents), { x: 400, y, size: 10, font: sans, color: ink });
    page.drawText(fmt(item.totalCents), { x: 480, y, size: 10, font: sansBold, color: ink });
    page.drawLine({ start: { x: 48, y: y - 7 }, end: { x: width - 48, y: y - 7 }, thickness: 0.5, color: lineCol });
    y -= 22;
  }

  // Totals block
  y -= 10;
  if (y < 150) {
    page = doc.addPage([width, height]);
    y = height - 90;
  }
  page.drawText('Subtotal:', { x: 380, y, size: 10, font: sans, color: muted });
  page.drawText(fmt(subtotalCents), { x: 470, y, size: 10, font: sans, color: ink });
  y -= 18;
  page.drawText(`Tax (${taxRate}%):`, { x: 380, y, size: 10, font: sans, color: muted });
  page.drawText(fmt(taxCents), { x: 470, y, size: 10, font: sans, color: ink });
  y -= 22;
  page.drawLine({ start: { x: 375, y: y + 14 }, end: { x: width - 48, y: y + 14 }, thickness: 1, color: forest });
  page.drawText('TOTAL:', { x: 380, y, size: 11, font: sansBold, color: forest });
  page.drawText(fmt(grandTotalCents), { x: 470, y, size: 11, font: sansBold, color: forest });

  const notes = asciiSafe(String(o.notes || '').trim());
  if (notes) {
    y -= 36;
    page.drawText('NOTES & TERMS', { x: 48, y, size: 8.5, font: sansBold, color: brass });
    y -= 16;
    for (const l of wrapText(notes, 78).slice(0, 5)) {
      page.drawText(l, { x: 48, y, size: 9.5, font: sans, color: muted });
      y -= 14;
    }
  }

  // Approval signature block
  page.drawLine({ start: { x: 48, y: 78 }, end: { x: 240, y: 78 }, thickness: 0.8, color: muted });
  page.drawText('Authorized Signature & Date', { x: 48, y: 64, size: 8.5, font: sans, color: muted });

  const slug = docType.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const safeRef = refNum.toLowerCase().replace(/[^a-z0-9-]+/g, '-');
  ctx.progress({ stage: `${docType} generated`, completed: 1, total: 1 });

  return {
    name: `${slug}-${safeRef}.pdf`,
    bytes: await doc.save(),
    mime: 'application/pdf',
    summary: `Generated ${docType} ${refNum} for ${toName}. Subtotal: ${fmt(subtotalCents)}, Tax: ${fmt(taxCents)}, Total: ${fmt(grandTotalCents)}.`,
  };
}
