import type { Evidence, Region } from '../core/story.ts';
import type { PageImage } from '../core/figures.ts';
import { ramp, lerp } from '../core/time.ts';
import type { Paint } from './paint.ts';

export function drawFigure(d: Paint, e: Evidence, r: Region, p: number, page?: PageImage) {
  const { a, b, soft, ink, base } = d.theme;
  if (!page) {
    d.box(59, 449, 602, 292, ink, 24, 0.075);
    d.text(d.tr('Relink the source PDF', '请重新关联原文 PDF'), 360, 579, 37, ink, 'center', 750, 539);
    d.text(d.tr('Open Edit → Attach PDF', '打开编辑 → 关联 PDF'), 360, 655, 24, soft, 'center', 600);
    return;
  }
  const { width: w, height: h, image } = page;
  const x = page.cropped ? 0 : w * r.x,
    y = page.cropped ? 0 : h * r.y,
    width = page.cropped ? w : w * r.w,
    height = page.cropped ? h : h * r.h;
  // Only the chosen rectangle is painted, including during the entrance animation.
  const progress = ramp(p, 0, 0.42);
  const scale = Math.min(626 / width, 495 / height) * lerp(0.84, 1, progress);
  const targetW = width * scale,
    targetH = height * scale;
  const mid = lerp(590, 578, progress);
  const bx = 360 - targetW / 2,
    by = mid - targetH / 2;
  d.box(bx - 5, by - 5, targetW + 10, targetH + 10, '#fff', 6);
  d.ctx.drawImage(image, x, y, width, height, bx, by, targetW, targetH);
  const c = progress < 0.99 ? b : a;
  d.label('PDF   /   ' + d.tr('Page ', '第 ') + e.page + d.tr('', ' 页'), 360, 867, 23, base, c);
  const r2 = ramp(p, 0.22, 0.33);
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
