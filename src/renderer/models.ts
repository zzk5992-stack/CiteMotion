import { tradeoff, mechanism, scores } from '../core/patterns.ts';
import { clamp, ramp, lerp } from '../core/time.ts';
import type { Evidence } from '../core/story.ts';
import { Paint, type Point } from './paint.ts';
import { bars } from './diagrams.ts';

const rectangle = { left: 266, right: 452, top: 510, bottom: 693 };
export function journey(bend: number, u: number): Point {
  return [76 + u * 568, 599 - 199 * bend * Math.sin(u * Math.PI)];
}
export function hits(bend: number) {
  const { top, left, bottom, right } = rectangle;
  return Array.from({ length: 161 }, (_, i) => journey(bend, i / 160)).findIndex(
    ([x, y]) => x >= left && x <= right && y >= top && y <= bottom,
  );
}
export function obstaclePlot(d: Paint, p: number, t: number, bend?: number) {
  const { ink, a, b, warm, base } = d.theme;
  const r = rectangle;
  const high = bend ?? 0.12 + 0.79 * ramp(p, 0.39, 0.72);
  const hit = hits(high);
  const tone = hit < 0 ? a : warm;
  d.box(39, 331, 642, 543, base, 23, 0.73);
  d.clip(39, 331, 642, 543, 23, () => {
    for (let i = 0; i <= 22; i++) d.line(40 + i * 32, 332, 40 + i * 32, 874, b, 1.1, 0.12);
    for (let i = 0; i < 20; i++) d.line(40, 332 + i * 32, 682, 332 + i * 32, b, 1.1, 0.12);
    for (const [x, y, w, h] of [
      [72, 348, 95, 109],
      [491, 712, 263, 162],
      [71, 716, 102, 212],
      [506, 312, 256, 136],
    ]) {
      d.box(x, y, w, h, b, 5, 0.1);
      for (let j = 0; j < 4; j++)
        d.box(x + 12 + (j * (w - 21)) / 4, y + 9, (w - 35) / 4, h - 16, b, 4, 0.11);
    }
    d.box(r.left, r.top, r.right - r.left, r.bottom - r.top, warm, 0, 0.17);
    d.clip(r.left, r.top, r.right - r.left, r.bottom - r.top, 0, () => {
      for (let i = -2; i < 21; i++) d.line(42 + i * 20, 686, 259 + i * 20, 511, warm, 3, 0.39);
    });
    d.box(r.left, r.top, r.right - r.left, r.bottom - r.top, warm, 0, 0.89, 2);
    d.label(d.tr('Obstacle', '障碍物'), 360, 656, 22, ink, base, 154);
    const u = bend == null ? clamp(ramp(p, 0.035, 0.38) + ramp(p, 0.43, 0.8) - (p > 0.43 ? 1 : 0)) : 1;
    const points = Array.from({ length: 161 }, (_, i) => journey(high, i / 160));
    d.path(points, ink, 3, 0.28);
    d.path(points.slice(0, Math.floor(160 * u) + 1), tone, 5.4);
    const pt = journey(high, bend == null ? u : (t * 0.29) % 1);
    d.halo(...pt, 43, tone, 0.63);
    d.dot(...pt, 9, ink);
    d.dot(...points[0], 8, b);
    d.dot(...points.at(-1)!, 11, ink, 0.92, 3);
    if (hit >= 0 && u >= hit / 160) {
      d.dot(...points[hit], 20 + 3 * Math.cos(6 * t), warm, 0.8, 3.2);
      d.dot(...points[hit], 9, warm);
    }
  });
  d.label(
    hit >= 0 ? d.tr('Crosses the wall', '轨迹穿越障碍') : d.tr('Clear path', '轨迹绕开障碍'),
    360,
    827,
    25,
    base,
    tone,
  );
}
export function scoresPlot(d: Paint, e: Evidence, p: number) {
  const result = scores(e.text);
  if (result)
    bars(
      d,
      'compare',
      e,
      {
        kind: 'compare',
        metric: result.label,
        rows: result.rows,
        unit: '%',
        context: d.tr(
          'Separate datasets · read each score on its own',
          '数据集不同，请分开解读各项结果',
        ),
      },
      p,
    );
}
function centered(d: Paint, x: number, y: number, label: string, w: number, px: number) {
  const { lines, size } = d.fit(label, w, px, 20, 3, 730);
  lines.forEach((line, i) =>
    d.text(
      line,
      x,
      y + size * (0.34 + (i - (lines.length - 1) / 2) * 1.17),
      size,
      d.theme.ink,
      'center',
      720,
      w,
    ),
  );
}
export function tradeoffPlot(d: Paint, e: Evidence, p: number, t: number, control?: number) {
  const info = tradeoff(e.text);
  if (!info) return;
  const { a, b, soft, ink } = d.theme;
  const theta = 0.38 * (control ?? Math.sin(t * 1.2 + 0.39) * (0.4 + 0.6 * ramp(p, 0, 0.23)));
  d.path(
    [
      [297, 802],
      [360, 610],
      [423, 802],
    ],
    soft,
    0,
    0.24,
  );
  d.line(244, 801, 476, 801, soft, 4);
  d.move(360, 610, () => d.line(-265, 0, 265, 0, ink, 8), theta);
  d.dot(360, 610, 25, d.theme.base);
  d.dot(360, 610, 17, ink);
  for (const side of [-1, 1]) {
    const c = side === 1 ? a : b;
    const x = 360 + side * 188 * Math.cos(theta),
      y = 610 + side * 188 * Math.sin(theta);
    d.line(x, y, x, y - 57, c, 4);
    d.box(x - 127, y - 192, 254, 133, c, 17, 0.16);
    d.box(x - 127, y - 192, 254, 133, c, 17, 0.72, 2);
    centered(d, x, y - 127, side === 1 ? info.right : info.left, 232, 31);
    d.dot(x, y, 11, c);
  }
  d.text(
    d.tr('Concept only · no measured curve', '概念示意，不代表实测曲线'),
    360,
    874,
    24,
    soft,
    'center',
    570,
    593,
  );
}
export function mechanismPlot(d: Paint, e: Evidence, p: number) {
  const info = mechanism(e.text);
  if (!info) return;
  const { a, b, ink, base } = d.theme;
  const u = ramp(p, 0.15, 0.65);
  d.line(360, 578, 360, 711, ink, 3, 0.18);
  const line = lerp(578, 704, u);
  d.arrow(360, 573, 360, line, a, 3, 14);
  d.halo(360, line, 61, a, 0.27);
  for (const [i, label] of [info.means, info.goal].entries()) {
    const c = i ? a : b;
    const y = i ? 713 : 459;
    d.fade(i ? 0.36 + 0.64 * u : 1, () => {
      d.box(65, y - 91, 590, 184, c, 23, 0.11);
      d.box(65, y - 91, 590, 184, c, 23, 0.69, 2);
      d.label(i ? d.tr('Purpose', '目的') : d.tr('Method', '方法'), 360, y - 91, 22, base, c);
      centered(d, 360, y + 10, label, 540, 39);
    });
  }
  d.text(
    d.tr('The stated goal · see experiments for performance', '图中是研究目的，效果须看实验'),
    360,
    880,
    21,
    ink,
    'center',
    550,
    590,
  );
}
