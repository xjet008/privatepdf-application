import { detectType } from './detection';
import { inspectMetadata } from './metadata';
import {
  checkCancelled,
  outputName,
  type EngineInput,
  type EngineOutput,
  type Settings,
  type EngineContext,
} from '../platform/types';
const cap = (w: number, h: number) => {
  if (
    !Number.isFinite(w) ||
    !Number.isFinite(h) ||
    w < 1 ||
    h < 1 ||
    w * h > 24_000_000 ||
    w > 16384 ||
    h > 16384
  )
    throw new Error('Use dimensions up to 16,384 pixels and 24 megapixels.');
};
const color = (s: unknown, fallback: string) =>
  /^#[0-9a-f]{6}$/i.test(String(s)) ? String(s) : fallback;
export async function processImages(
  operation: string,
  inputs: EngineInput[],
  o: Settings,
  ctx: EngineContext,
): Promise<EngineOutput[]> {
  if (typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined')
    throw new Error(
      'This browser needs OffscreenCanvas and image decoding support. Try a current Chromium or Firefox browser.',
    );
  const outputs: EngineOutput[] = [];
  for (let i = 0; i < inputs.length; i++) {
    checkCancelled(ctx);
    const f = inputs[i],
      mime = detectType(f.bytes, f.name);
    ctx.progress({ stage: `Decoding ${f.name}`, completed: i, total: inputs.length });
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/bmp'].includes(mime))
      throw new Error(
        'Image processing supports JPEG, PNG, WebP, GIF first frame and BMP input. SVG, HEIC and TIFF require an audited decoder.',
      );
    const meta = inspectMetadata(f.bytes, f.name);
    if (mime === 'image/gif' || meta.animation === true) {
      if (!o.allowAnimation)
        throw new Error(
          'This input may be animated. Enable first-frame export to explicitly create a still image.',
        );
    }
    if (meta.width && meta.height) cap(Number(meta.width), Number(meta.height));
    const bitmap = await createImageBitmap(
      new Blob([Uint8Array.from(f.bytes).buffer], { type: mime }),
      { imageOrientation: 'from-image' },
    );
    let canvas: OffscreenCanvas | undefined;
    try {
      let width = bitmap.width,
        height = bitmap.height;
      cap(width, height);
      let sx = 0,
        sy = 0,
        sw = width,
        sh = height;
      if (operation === 'resize') {
        const w = Number(o.width),
          h = Number(o.height);
        cap(w, h);
        const ratio =
          o.mode === 'cover' ? Math.max(w / width, h / height) : Math.min(w / width, h / height);
        const scale = o.noUpscale ? Math.min(1, ratio) : ratio;
        if (o.mode === 'stretch') {
          width = o.noUpscale ? Math.min(width, w) : w;
          height = o.noUpscale ? Math.min(height, h) : h;
        } else if (o.mode === 'cover') {
          width = Math.round(Math.min(w, o.noUpscale ? bitmap.width : w));
          height = Math.round(Math.min(h, o.noUpscale ? bitmap.height : h));
          const crop = Math.max(width / bitmap.width, height / bitmap.height);
          sw = width / crop;
          sh = height / crop;
          sx = (bitmap.width - sw) / 2;
          sy = (bitmap.height - sh) / 2;
        } else {
          width = Math.max(1, Math.round(width * scale));
          height = Math.max(1, Math.round(height * scale));
        }
      } else if (operation === 'crop') {
        sx = Number(o.x);
        sy = Number(o.y);
        sw = Number(o.width);
        sh = Number(o.height);
        if (sx < 0 || sy < 0 || sw < 1 || sh < 1 || sx + sw > width || sy + sh > height)
          throw new Error('Crop rectangle must be inside the image.');
        width = sw;
        height = sh;
      } else if (operation === 'rotate' && Number(o.angle) % 180) {
        [width, height] = [height, width];
      } else if (operation === 'border') {
        width += 2 * Number(o.padding);
        height += 2 * Number(o.padding);
      }
      cap(width, height);
      canvas = new OffscreenCanvas(width, height);
      const c = canvas.getContext('2d');
      if (!c) throw new Error('Canvas is unavailable.');
      const format = String(o.format || 'png');
      if (!['jpeg', 'png', 'webp'].includes(format)) throw new Error('Unsupported output format.');
      if (format === 'jpeg' || operation === 'border') {
        c.fillStyle = color(operation === 'border' ? o.color : o.background, '#ffffff');
        c.fillRect(0, 0, width, height);
      }
      c.imageSmoothingEnabled = true;
      c.imageSmoothingQuality = 'high';
      if (operation === 'adjust') {
        if (!('filter' in c)) throw new Error('Image adjustments are unsupported in this browser.');
        c.filter = `brightness(${Number(o.brightness) / 100}) contrast(${Number(o.contrast) / 100}) saturate(${Number(o.saturation) / 100}) grayscale(${o.grayscale ? 1 : 0})`;
      }
      if (operation === 'rotate') {
        c.save();
        c.translate(width / 2, height / 2);
        c.rotate((Number(o.angle) * Math.PI) / 180);
        c.scale(o.flipX ? -1 : 1, o.flipY ? -1 : 1);
        c.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2);
        c.restore();
      } else
        c.drawImage(
          bitmap,
          sx,
          sy,
          sw,
          sh,
          operation === 'border' ? Number(o.padding) : 0,
          operation === 'border' ? Number(o.padding) : 0,
          operation === 'border' ? bitmap.width : width,
          operation === 'border' ? bitmap.height : height,
        );
      if (operation === 'redact') {
        const x = Number(o.x),
          y = Number(o.y),
          w = Number(o.width),
          h = Number(o.height);
        if (x < 0 || y < 0 || w < 1 || h < 1 || x + w > width || y + h > height)
          throw new Error('Redaction rectangle must be inside the image.');
        if (o.redaction === 'pixelate') {
          const tiny = new OffscreenCanvas(
            Math.max(1, Math.ceil(w / 16)),
            Math.max(1, Math.ceil(h / 16)),
          );
          const t = tiny.getContext('2d')!;
          t.drawImage(canvas, x, y, w, h, 0, 0, tiny.width, tiny.height);
          c.imageSmoothingEnabled = false;
          c.drawImage(tiny, 0, 0, tiny.width, tiny.height, x, y, w, h);
          tiny.width = tiny.height = 1;
        } else {
          c.fillStyle = color(o.color, '#000000');
          c.fillRect(x, y, w, h);
        }
      }
      if (operation === 'watermark') {
        const label = String(o.text || 'CONFIDENTIAL');
        const fontSize = Math.max(8, Math.min(300, Number(o.fontSize || 32)));
        const fontStyle = String(o.fontStyle || 'sans-bold');
        const fontFamily = fontStyle.startsWith('serif')
          ? 'Georgia, serif'
          : fontStyle === 'mono'
            ? 'monospace'
            : 'sans-serif';
        const weight = fontStyle.includes('bold') || fontStyle === 'mono' ? 'bold ' : '';
        const italic = fontStyle.includes('italic') ? 'italic ' : '';
        c.font = `${italic}${weight}${fontSize}px ${fontFamily}`;
        c.fillStyle = color(o.color, '#ffffff');
        c.strokeStyle = '#000000';
        c.lineWidth = Math.max(1.5, fontSize / 16);
        const alpha = Number.isFinite(Number(o.opacity))
          ? Math.max(0.05, Math.min(1, Number(o.opacity)))
          : 0.75;
        const angleDeg = Number.isFinite(Number(o.angle)) ? Number(o.angle) : 0;
        const rad = (-angleDeg * Math.PI) / 180;
        const layout = String(o.layout || 'bottom-right');
        const useOutline = o.outline !== false;

        const drawStamp = (
          x: number,
          y: number,
          align: CanvasTextAlign = 'center',
          baseline: CanvasTextBaseline = 'middle',
        ) => {
          c.save();
          c.globalAlpha = alpha;
          c.translate(x, y);
          c.rotate(rad);
          c.textAlign = align;
          c.textBaseline = baseline;
          const maxW = Math.max(1, width - 32);
          if (useOutline) c.strokeText(label, 0, 0, maxW);
          c.fillText(label, 0, 0, maxW);
          c.restore();
        };

        const pad = Math.max(16, Math.round(fontSize * 0.6));
        if (layout === 'bottom-right') drawStamp(width - pad, height - pad, 'right', 'bottom');
        else if (layout === 'bottom-left') drawStamp(pad, height - pad, 'left', 'bottom');
        else if (layout === 'top-right') drawStamp(width - pad, pad, 'right', 'top');
        else if (layout === 'top-left') drawStamp(pad, pad, 'left', 'top');
        else if (layout === 'center') drawStamp(width / 2, height / 2);
        else if (layout === 'diagonal-repeat') {
          const measured = Math.max(c.measureText(label).width, fontSize * 3);
          const stepX = Math.max(measured + 64, width / 3);
          const stepY = Math.max(fontSize * 3.4, height / 4);
          let rowIdx = 0;
          for (let cy = stepY * 0.5; cy < height + stepY * 0.25; cy += stepY) {
            const offset = rowIdx % 2 === 1 ? stepX * 0.5 : 0;
            for (let cx = stepX * 0.35 + offset; cx < width + stepX * 0.25; cx += stepX) {
              drawStamp(cx, cy);
            }
            rowIdx++;
          }
        } else {
          const rows =
            layout === 'grid-2x2'
              ? 2
              : layout === 'grid-3x3'
                ? 3
                : Math.max(1, Math.min(8, Math.round(Number(o.rows || 3))));
          const cols =
            layout === 'grid-2x2'
              ? 2
              : layout === 'grid-3x3'
                ? 3
                : Math.max(1, Math.min(8, Math.round(Number(o.cols || 2))));
          for (let r = 0; r < rows; r++) {
            const cy = rows === 1 ? height / 2 : pad + ((height - pad * 2) * (r + 0.5)) / rows;
            for (let col = 0; col < cols; col++) {
              const cx = cols === 1 ? width / 2 : pad + ((width - pad * 2) * (col + 0.5)) / cols;
              drawStamp(cx, cy);
            }
          }
        }
      }
      ctx.progress({ stage: `Encoding ${f.name}`, completed: i, total: inputs.length });
      let blob = await canvas.convertToBlob({
        type: `image/${format}`,
        quality: Number(o.quality || 85) / 100,
      });
      const target = Number(o.targetKB || 0) * 1024;
      if (operation === 'compress' && target > 0 && format !== 'png') {
        let low = 0.05,
          high = Number(o.quality || 85) / 100,
          best = blob;
        for (let attempt = 0; attempt < 7; attempt++) {
          checkCancelled(ctx);
          const q = (low + high) / 2,
            next = await canvas.convertToBlob({ type: `image/${format}`, quality: q });
          if (next.size <= target) {
            best = next;
            low = q;
          } else {
            high = q;
            if (best.size > target && next.size < best.size) best = next;
          }
        }
        blob = best;
      }
      if (blob.type !== `image/${format}`)
        throw new Error(`This browser cannot encode ${format.toUpperCase()}. Choose PNG or JPEG.`);
      outputs.push({
        name: outputName(f.name, operation, format === 'jpeg' ? 'jpg' : format),
        bytes: new Uint8Array(await blob.arrayBuffer()),
        mime: blob.type,
        summary: `${bitmap.width} × ${bitmap.height} → ${width} × ${height}. ${f.bytes.length} → ${blob.size} bytes. Re-encoding removes optional metadata and may change color profiles. ${target && blob.size > target ? 'Target size could not be reached at the permitted quality.' : ''}`,
      });
    } finally {
      bitmap.close();
      if (canvas) canvas.width = canvas.height = 1;
    }
  }
  return outputs;
}
