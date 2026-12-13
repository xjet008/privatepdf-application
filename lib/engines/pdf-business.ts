import {
  PDFDocument,
  StandardFonts,
  rgb,
  PDFTextField,
  PDFCheckBox,
  PDFDropdown,
  PDFOptionList,
  PDFRadioGroup,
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

  const forest = rgb(0.129, 0.31, 0.251);
  const brass = rgb(0.502, 0.392, 0.235);
  const ink = rgb(0.145, 0.227, 0.2);
  const muted = rgb(0.35, 0.4, 0.36);

  // Classical stationery frame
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

  const label = asciiSafe(String(o.label || 'DOCUMENT COVER SHEET')).toUpperCase();
  cover.drawText(label, { x: 72, y: height - 115, size: 10, font: sansBold, color: brass });

  const title = asciiSafe(
    String(o.title || file.name.replace(/\.pdf$/i, '') || 'Untitled Document'),
  );
  let y = height - 160;
  for (const line of wrapText(title, 36).slice(0, 4)) {
    cover.drawText(line, { x: 72, y, size: 26, font: serifBold, color: ink });
    y -= 34;
  }

  const subtitle = asciiSafe(String(o.subtitle || '').trim());
  if (subtitle) {
    y -= 6;
    for (const line of wrapText(subtitle, 62).slice(0, 3)) {
      cover.drawText(line, { x: 72, y, size: 13, font: serif, color: muted });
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

  const forest = rgb(0.129, 0.31, 0.251);
  const brass = rgb(0.502, 0.392, 0.235);
  const ink = rgb(0.145, 0.227, 0.2);
  const muted = rgb(0.35, 0.4, 0.36);
  const lineCol = rgb(0.85, 0.86, 0.82);

  const width = 595.28;
  const height = 841.89;
  let page = doc.addPage([width, height]);

  // Top banner rule
  page.drawRectangle({ x: 48, y: height - 56, width: width - 96, height: 8, color: forest });
  page.drawText(asciiSafe(docType.toUpperCase()), {
    x: 48,
    y: height - 96,
    size: 24,
    font: serifBold,
    color: ink,
  });

  const refNum = asciiSafe(String(o.documentNumber || `${docType.slice(0, 2).toUpperCase()}-1001`));
  const issueDate = asciiSafe(String(o.issueDate || new Date().toLocaleDateString('en-CA')));
  const validUntil = asciiSafe(String(o.validUntil || 'Net 30'));

  page.drawText(`Reference: ${refNum}`, { x: 360, y: height - 84, size: 10, font: sansBold, color: ink });
  page.drawText(`Date: ${issueDate}`, { x: 360, y: height - 100, size: 9.5, font: sans, color: muted });
  page.drawText(`Terms / Valid: ${validUntil}`, {
    x: 360,
    y: height - 115,
    size: 9.5,
    font: sans,
    color: muted,
  });

  // From / To blocks
  const fromName = asciiSafe(String(o.fromName || 'Your Company Name'));
  const fromDetails = asciiSafe(String(o.fromDetails || ''));
  const toName = asciiSafe(String(o.toName || 'Client / Vendor Name'));
  const toDetails = asciiSafe(String(o.toDetails || ''));

  page.drawText('FROM', { x: 48, y: height - 150, size: 8.5, font: sansBold, color: brass });
  page.drawText(fromName, { x: 48, y: height - 166, size: 11, font: sansBold, color: ink });
  let fy = height - 181;
  for (const l of wrapText(fromDetails, 36).slice(0, 3)) {
    page.drawText(l, { x: 48, y: fy, size: 9.5, font: sans, color: muted });
    fy -= 14;
  }

  page.drawText('TO', { x: 310, y: height - 150, size: 8.5, font: sansBold, color: brass });
  page.drawText(toName, { x: 310, y: height - 166, size: 11, font: sansBold, color: ink });
  let ty = height - 181;
  for (const l of wrapText(toDetails, 36).slice(0, 3)) {
    page.drawText(l, { x: 310, y: ty, size: 9.5, font: sans, color: muted });
    ty -= 14;
  }

  // Table header
  let y = height - 245;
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
