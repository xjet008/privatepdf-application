import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { sheetSize } from './pdf-layout';
import { supportedText } from './pdf-annotations';
import { checkCancelled, type Settings, type EngineContext } from '../platform/types';
type Run = { text: string; font: PDFFont };
export function wrapRuns(
  runs: Run[],
  size: number,
  width: number,
  preserveLeading = false,
): Run[][] {
  const lines: Run[][] = [[]];
  let used = 0;
  const push = (text: string, font: PDFFont) => {
    const line = lines[lines.length - 1],
      last = line.at(-1);
    if (last?.font === font) last.text += text;
    else line.push({ text, font });
    used += font.widthOfTextAtSize(text, size);
  };
  for (const run of runs) {
    supportedText(run.font, run.text);
    for (const word of run.text.split(/(\s+)/).filter(Boolean)) {
      const length = run.font.widthOfTextAtSize(word, size);
      if (used + length > width && used > 0) {
        lines.push([]);
        used = 0;
      }
      if (/^\s+$/.test(word) && used === 0 && !preserveLeading) continue;
      if (length <= width) push(word, run.font);
      else
        for (const char of word) {
          const length = run.font.widthOfTextAtSize(char, size);
          if (length > width) throw new Error('The report column is too narrow for its font size.');
          if (used + length > width) {
            lines.push([]);
            used = 0;
          }
          push(char, run.font);
        }
    }
  }
  return lines;
}
export async function reportPdf(
  content: string,
  o: Settings,
  ctx: EngineContext,
  mode: 'plain' | 'markdown' | 'json',
  title: string,
) {
  if (content.length > 1_000_000)
    throw new Error('PDF report text is limited to one million characters. Split the input first.');
  const doc = await PDFDocument.create(),
    [width, height] = sheetSize(o),
    margin = Number(o.margin ?? 36),
    base = Number(o.fontSize || 11);
  const regular = await doc.embedFont(StandardFonts.Helvetica),
    bold = await doc.embedFont(StandardFonts.HelveticaBold),
    italic = await doc.embedFont(StandardFonts.HelveticaOblique),
    mono = await doc.embedFont(StandardFonts.Courier);
  if (width - 2 * margin < 50 || height - 2 * margin < 50)
    throw new Error('Reduce the report margins.');
  let page: PDFPage,
    y = height - margin,
    code = false;
  const add = () => {
    if (doc.getPageCount() >= 500) throw new Error('PDF reports are limited to 500 pages.');
    page = doc.addPage([width, height]);
    y = height - margin;
    ctx.progress({ stage: 'Writing report pages', completed: doc.getPageCount() });
  };
  add();
  const write = (runs: Run[], size: number, indent = 0) => {
    for (const line of wrapRuns(runs, size, width - 2 * margin - indent, mode === 'json' || code)) {
      checkCancelled(ctx);
      if (y - size * 1.4 < margin + 18) add();
      let x = margin + indent;
      for (const r of line) {
        page.drawText(r.text, { x, y: y - size, size, font: r.font, color: rgb(0.12, 0.18, 0.16) });
        x += r.font.widthOfTextAtSize(r.text, size);
      }
      y -= size * 1.45;
    }
  };
  function inline(text: string, normal: PDFFont): Run[] {
    const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g);
    return parts
      .filter(Boolean)
      .map((text) =>
        text.startsWith('**') && text.endsWith('**')
          ? { text: text.slice(2, -2), font: bold }
          : text.startsWith('`') && text.endsWith('`')
            ? { text: text.slice(1, -1), font: mono }
            : text.startsWith('*') && text.endsWith('*')
              ? { text: text.slice(1, -1), font: italic }
              : { text, font: normal },
      );
  }
  for (const raw of content.replace(/\r\n?/g, '\n').replaceAll('\t', '    ').split('\n')) {
    checkCancelled(ctx);
    if (!raw.trim()) {
      y -= base * 0.7;
      continue;
    }
    if (mode === 'markdown') {
      if (/^\s*```/.test(raw)) {
        code = !code;
        y -= base * 0.5;
        continue;
      }
      if (code) {
        write([{ text: raw, font: mono }], base);
        continue;
      }
      const heading = /^(#{1,6})\s+(.+)$/.exec(raw);
      if (heading) {
        y -= base * 0.7;
        write(inline(heading[2], bold), Math.max(base + 2, base + 14 - heading[1].length * 2));
        y -= base * 0.4;
        continue;
      }
      const list = /^\s*(?:[-*+]\s+|\d+[.)]\s+)(.+)$/.exec(raw);
      if (list) {
        write([{ text: '• ', font: regular }, ...inline(list[1], regular)], base, 8);
        continue;
      }
      if (/^>\s?/.test(raw)) {
        write(inline(raw.replace(/^>\s?/, ''), italic), base, 12);
        continue;
      }
      write(inline(raw, regular), base);
    } else write([{ text: raw, font: mode === 'json' ? mono : regular }], base);
  }
  doc.getPages().forEach((p, i) =>
    p.drawText(`${i + 1} / ${doc.getPageCount()}`, {
      x: margin,
      y: 18,
      size: 8,
      font: regular,
      color: rgb(0.4, 0.45, 0.42),
    }),
  );
  doc.setTitle(title);
  doc.setCreator('PrivatePDF');
  return doc;
}
export async function tablePdf(rows: string[][], o: Settings, ctx: EngineContext, title: string) {
  if (!rows.length || rows.length > 10001)
    throw new Error('CSV reports need 1–10,001 rows including the header.');
  const count = Math.max(...rows.map((r) => r.length));
  if (count > 20)
    throw new Error('CSV PDF reports support at most 20 columns. Select fewer columns first.');
  const doc = await PDFDocument.create(),
    [width, height] = sheetSize(o),
    font = await doc.embedFont(StandardFonts.Helvetica),
    bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const margin = Number(o.margin ?? 36),
    size = Number(o.fontSize || 9),
    cw = (width - 2 * margin) / count,
    lineHeight = size * 1.25;
  if (cw < 20)
    throw new Error('Columns are too narrow. Use landscape, smaller margins or fewer columns.');
  let page: PDFPage,
    y = height - margin;
  const lines = (row: string[], header = false) =>
    Array.from({ length: count }, (_, i) =>
      wrapRuns(
        [{ text: (row[i] || '').replace(/[\r\n\t]/g, ' '), font: header ? bold : font }],
        size,
        cw - 10,
      ),
    );
  const draw = (row: Run[][][], header = false) => {
    const height = Math.max(...row.map((c) => c.length)) * lineHeight + 10;
    if (height > heightAvailable())
      throw new Error(
        'A CSV row is too tall to fit on one page. Shorten cells or reduce the font size.',
      );
    row.forEach((cell, col) => {
      page.drawRectangle({
        x: margin + col * cw,
        y: y - height,
        width: cw,
        height,
        borderColor: rgb(0.75, 0.8, 0.76),
        borderWidth: 0.5,
        ...(header ? { color: rgb(0.9, 0.94, 0.9) } : {}),
      });
      cell.forEach((line, n) => {
        let x = margin + col * cw + 5;
        for (const r of line) {
          page.drawText(r.text, {
            x,
            y: y - 5 - size - n * lineHeight,
            font: r.font,
            size,
            color: rgb(0.12, 0.18, 0.16),
          });
          x += r.font.widthOfTextAtSize(r.text, size);
        }
      });
    });
    y -= height;
    return height;
  };
  const heightAvailable = () => height - 2 * margin - 30;
  const header = lines(rows[0], true),
    headerHeight = Math.max(...header.map((c) => c.length)) * lineHeight + 10;
  const add = () => {
    if (doc.getPageCount() >= 500) throw new Error('CSV reports are limited to 500 pages.');
    page = doc.addPage([width, height]);
    y = height - margin;
    draw(header, true);
  };
  add();
  for (let i = 1; i < rows.length; i++) {
    checkCancelled(ctx);
    const row = lines(rows[i]),
      rh = Math.max(...row.map((c) => c.length)) * lineHeight + 10;
    if (rh + headerHeight > heightAvailable())
      throw new Error(`Row ${i + 1} is too tall to fit on a page.`);
    if (y - rh < margin + 20) add();
    draw(row);
    ctx.progress({ stage: 'Writing CSV rows', completed: i, total: rows.length - 1 });
  }
  doc
    .getPages()
    .forEach((p, i) =>
      p.drawText(`${i + 1} / ${doc.getPageCount()}`, { x: margin, y: 18, size: 8, font }),
    );
  doc.setTitle(title);
  return doc;
}
