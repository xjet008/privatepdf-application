import { PDFDocument, degrees, type PDFPage } from 'pdf-lib';
import { parsePages } from '../pdf-engine';
import { readPageEdits } from '../platform/pdf-edit-model';
import { checkCancelled, type Settings, type EngineContext } from '../platform/types';
export function sheetSize(o: Settings): [number, number] {
  const size: [number, number] =
    o.paper === 'Letter' ? [612, 792] : o.paper === 'Legal' ? [612, 1008] : [595.28, 841.89];
  return o.landscape ? [size[1], size[0]] : size;
}
export function pageFrame(page: PDFPage) {
  const box = page.getCropBox();
  const rotation = ((page.getRotation().angle % 360) + 360) % 360;
  if (![0, 90, 180, 270].includes(rotation))
    throw new Error('Page rotation must be a multiple of 90 degrees.');
  return {
    width: rotation % 180 ? box.height : box.width,
    height: rotation % 180 ? box.width : box.height,
    rotation,
    point: (left: number, top: number) => {
      const [x, y] =
        rotation === 90
          ? [top, left]
          : rotation === 180
            ? [box.width - left, top]
            : rotation === 270
              ? [box.width - top, box.height - left]
              : [left, box.height - top];
      return { x: box.x + x, y: box.y + y };
    },
  };
}
export function visualRectangle(
  page: PDFPage,
  left: number,
  top: number,
  width: number,
  height: number,
) {
  const frame = pageFrame(page);
  if (
    ![left, top, width, height].every(Number.isFinite) ||
    left < 0 ||
    top < 0 ||
    width <= 0 ||
    height <= 0 ||
    left + width > frame.width + 0.01 ||
    top + height > frame.height + 0.01
  )
    throw new Error(
      'The selected area must fit inside the visible page. Positions use points (72 points = one inch).',
    );
  const a = frame.point(left, top),
    b = frame.point(left + width, top + height);
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(b.x - a.x),
    height: Math.abs(b.y - a.y),
  };
}
export function bookletOrder(count: number): (number | null)[][] {
  const padded = Math.ceil(count / 4) * 4,
    result: (number | null)[][] = [];
  let lo = 0,
    hi = padded - 1;
  const page = (i: number) => (i < count ? i : null);
  while (lo < hi) {
    result.push([page(hi--), page(lo++)], [page(lo++), page(hi--)]);
  }
  return result;
}
async function drawFitted(
  source: PDFPage,
  target: PDFPage,
  left: number,
  bottom: number,
  width: number,
  height: number,
) {
  // Truly empty source pages have no content stream to embed.
  if (!source.node.Contents()) return;
  const box = source.getCropBox(),
    r = pageFrame(source).rotation;
  const embedded = await target.doc.embedPage(source, {
    left: box.x,
    bottom: box.y,
    right: box.x + box.width,
    top: box.y + box.height,
  });
  const rw = r % 180 ? embedded.height : embedded.width,
    rh = r % 180 ? embedded.width : embedded.height;
  const scale = Math.min(width / rw, height / rh),
    x = left + (width - rw * scale) / 2,
    y = bottom + (height - rh * scale) / 2;
  target.drawPage(embedded, {
    x: x + (r === 180 ? embedded.width * scale : r === 270 ? embedded.height * scale : 0),
    y: y + (r === 90 ? embedded.width * scale : r === 180 ? embedded.height * scale : 0),
    xScale: scale,
    yScale: scale,
    rotate: degrees(-r),
  });
}
export async function layoutPdf(
  operation: string,
  doc: PDFDocument,
  o: Settings,
  ctx: EngineContext,
) {
  if (operation === 'organize') {
    const edits = readPageEdits(String(o.layout || ''), doc.getPageCount()),
      target = await PDFDocument.create();
    for (let i = 0; i < edits.length; i++) {
      checkCancelled(ctx);
      const e = edits[i],
        [page] = await target.copyPages(doc, [e.page - 1]);
      page.setRotation(degrees((page.getRotation().angle + e.rotation) % 360));
      target.addPage(page);
      ctx.progress({ stage: 'Organizing pages', completed: i + 1, total: edits.length });
    }
    return target;
  }
  if (operation === 'insert-blank') {
    const after = Number(o.after || 0),
      count = Number(o.count || 1);
    if (after > doc.getPageCount())
      throw new Error('The insertion position is after the last page.');
    const neighbor = doc.getPage(Math.max(0, after - 1));
    const size =
      o.paper === 'Original'
        ? ([neighbor.getWidth(), neighbor.getHeight()] as [number, number])
        : sheetSize(o);
    for (let i = 0; i < count; i++) {
      checkCancelled(ctx);
      doc.insertPage(after + i, size);
    }
    return doc;
  }
  if (operation === 'crop') {
    for (const i of parsePages(String(o.pages || ''), doc.getPageCount())) {
      checkCancelled(ctx);
      const p = doc.getPage(i),
        frame = pageFrame(p);
      const left = Number(o.left || 0),
        top = Number(o.top || 0),
        right = Number(o.right || 0),
        bottom = Number(o.bottom || 0);
      const b = visualRectangle(
        p,
        left,
        top,
        frame.width - left - right,
        frame.height - top - bottom,
      );
      p.setCropBox(b.x, b.y, b.width, b.height);
    }
    return doc;
  }
  const selected = parsePages(String(o.pages || ''), doc.getPageCount()),
    target = await PDFDocument.create();
  const per = operation === 'booklet' ? 2 : Number(o.perSheet || 4),
    cols = per === 9 ? 3 : 2,
    rows = Math.ceil(per / cols);
  const [w, h] = sheetSize(o),
    margin = Number(o.margin ?? 24),
    gap = Number(o.gap ?? 12);
  const cw = (w - 2 * margin - (cols - 1) * gap) / cols,
    ch = (h - 2 * margin - (rows - 1) * gap) / rows;
  if (cw < 20 || ch < 20) throw new Error('Margins and gaps leave no usable space on the sheet.');
  const spreads =
    operation === 'booklet'
      ? bookletOrder(selected.length).map((s) => s.map((i) => (i === null ? null : selected[i])))
      : Array.from({ length: Math.ceil(selected.length / per) }, (_, i) =>
          selected.slice(i * per, (i + 1) * per),
        );
  for (let i = 0; i < spreads.length; i++) {
    checkCancelled(ctx);
    const page = target.addPage([w, h]);
    for (let j = 0; j < spreads[i].length; j++) {
      const source = spreads[i][j];
      if (source === null) continue;
      await drawFitted(
        doc.getPage(source),
        page,
        margin + (j % cols) * (cw + gap),
        h - margin - (Math.floor(j / cols) + 1) * ch - Math.floor(j / cols) * gap,
        cw,
        ch,
      );
    }
    ctx.progress({ stage: 'Laying out sheets', completed: i + 1, total: spreads.length });
  }
  return target;
}
