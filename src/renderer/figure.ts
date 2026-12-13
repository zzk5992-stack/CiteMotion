import type { Evidence, Region, Lens, View } from '../core/story.ts';
import { sourceRect, type PageImage } from '../core/figures.ts';
import { clamp, ramp, lerp } from '../core/time.ts';
import type { Paint } from './paint.ts';

export function detailArea(width: number, height: number, lens: Lens): Region {
  const scale = Math.min(626 / width, 495 / height) * clamp(lens.zoom, 1, 4);
  const w = Math.min(1, 626 / (width * scale)),
    h = Math.min(1, 495 / (height * scale));
  return { x: clamp(lens.x - w / 2, 0, 1 - w), y: clamp(lens.y - h / 2, 0, 1 - h), w, h };
}
export function animatedFocus(focus: Lens, p: number): Lens {
  const amount = ramp(p, 0.15, 0.5) * (1 - ramp(p, 0.76, 0.975));
  return { ...focus, zoom: lerp(1, focus.zoom, amount) };
}

export function drawHighlight(
  ctx: CanvasRenderingContext2D,
  rendered: Region,
  area: Region,
  alpha: number,
) {
  if (alpha <= 0) return;
  const { x, y, w, h } = rendered;
  const left = x + w * area.x,
    top = y + h * area.y,
    width = w * area.w,
    height = h * area.h;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.rect(left, top, width, height);
  ctx.fillStyle = 'rgba(7,27,26,0.26)';
  ctx.fill('evenodd');
  ctx.strokeStyle = '#0b4032';
  ctx.lineWidth = 5;
  ctx.strokeRect(left, top, width, height);
  ctx.strokeStyle = '#d1ff85';
  ctx.lineWidth = 2.8;
  ctx.strokeRect(left, top, width, height);
  ctx.restore();
}
export function drawFigure(
  d: Paint,
  e: Evidence,
  art: View<'figure'>,
  p: number,
  page?: PageImage,
  control?: Lens,
) {
  const { a, b, soft, ink, base } = d.theme;
  if (!page) {
    d.box(59, 449, 602, 292, ink, 24, 0.075);
    d.text(d.tr('Relink the source PDF', '请重新关联原文 PDF'), 360, 579, 37, ink, 'center', 750, 539);
    d.text(d.tr('Open Edit → Attach PDF', '打开编辑 → 关联 PDF'), 360, 655, 24, soft, 'center', 600);
    return;
  }
  const { image } = page;
  const crop = sourceRect(page, art.region);
  const highlight = !control && art.focus?.mode === 'highlight' ? art.focus : undefined;
  const lens =
    control ?? (art.focus && !highlight ? animatedFocus(art.focus, p) : { x: 0.5, y: 0.5, zoom: 1 });
  const view = detailArea(crop.w, crop.h, lens);
  const x = crop.x + view.x * crop.w,
    y = crop.y + view.y * crop.h;
  const width = view.w * crop.w,
    height = view.h * crop.h;
  const progress = control ? 1 : ramp(p, 0, art.focus ? 0.15 : 0.42);
  const scale = Math.min(626 / crop.w, 495 / crop.h) * lens.zoom * lerp(0.84, 1, progress);
  const targetW = width * scale,
    targetH = height * scale;
  const mid = lerp(590, 578, progress);
  const bx = 360 - targetW / 2,
    by = mid - targetH / 2;
  d.box(bx - 5, by - 5, targetW + 10, targetH + 10, '#fff', 6);
  d.ctx.drawImage(image, x, y, width, height, bx, by, targetW, targetH);
  if (highlight)
    drawHighlight(
      d.ctx,
      { x: bx, y: by, w: targetW, h: targetH },
      detailArea(crop.w, crop.h, highlight),
      ramp(p, 0.16, 0.31) * (1 - ramp(p, 0.78, 0.96)),
    );
  const c = progress < 0.99 ? b : a;
  d.label(
    'PDF   /   ' +
      d.tr('Page ', '第 ') +
      e.page +
      d.tr('', ' 页') +
      (highlight
        ? d.tr('   ·   Highlight', '   ·   讲解标注')
        : lens.zoom > 1.04
          ? '   ·   ' + lens.zoom.toFixed(1) + '×'
          : ''),
    360,
    867,
    23,
    base,
    c,
  );
  const r2 = control ? 1 : ramp(p, 0.22, 0.33);
  if (r2 > 0) {
    for (const side of [-1, 1])
      for (const vertical of [-1, 1]) {
        const xx = 360 + side * (targetW / 2 + 10),
          yy = mid + vertical * (targetH / 2 + 10);
        d.line(xx, yy, xx - side * Math.min(targetW / 3, 19), yy, c, 3, r2);
        d.line(xx, yy, xx, yy - vertical * Math.min(targetH / 3, 19), c, 3, r2);
      }
  }
}
