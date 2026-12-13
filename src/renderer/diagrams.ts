import { patchCount, scopes } from '../core/grounding.ts';
import type { Evidence, View } from '../core/story.ts';
import { clamp, easeOut, lerp, ramp } from '../core/time.ts';
import { Paint, type Point } from './paint.ts';

function mesh(d: Paint) {
  const { ink } = d.theme;
  for (let x = 52; x <= 681; x += 28) for (let y = 331; y <= 892; y += 28) d.dot(x, y, 1.25, ink, 0.13);
}
function panel(d: Paint) {
  d.box(39, 317, 642, 577, '#011321', 26, 0.38);
  d.box(39, 317, 642, 577, d.theme.ink, 26, 0.14, 1.7);
}
export function bars(
  d: Paint,
  kind: 'compare' | 'horizons',
  src: Evidence,
  config: View<'compare'> | undefined,
  p: number,
) {
  const { ink, a, b, soft } = d.theme;
  panel(d);
  const rows =
    kind === 'compare' && config
      ? config.rows
      : scopes(src.text).map(([v, h]) => ({ label: d.tr('At ', '条件 ') + h, value: v.slice(0, -1) }));
  const unit = config?.unit ?? '%';
  d.text(config?.metric ?? d.tr('MSE reduction', '均方误差降幅'), 75, 389, 35, ink, 'left', 750, 420);
  d.text(unit, 643, 389, 29, a, 'right', 600, 126);
  d.line(74, 423, 646, 423, ink, 1.5, 0.17);
  const span = 354 / rows.length;
  const max = Math.max(...rows.map((r) => Number(r.value)), 0.0000001);
  for (const [i, row] of rows.entries()) {
    const y = 428 + span * (i + 0.52);
    const u = easeOut((p - 0.045 - (0.36 * i) / rows.length) / 0.35);
    const c = i % 2 === 0 ? b : a;
    const val = row.value + (unit === '%' ? '' : ' ') + unit;
    d.text(row.label, 75, y, Math.min(32, span * 0.34), ink, 'left', 600, 281, 0.52 + 0.48 * u);
    d.text(val, 645, y, Math.min(52, span * 0.51), c, 'right', 780, 270, 0.24 + u * 0.76);
    d.box(76, y + 18, 568, Math.min(23, span * 0.23), ink, 14, 0.1);
    const w = ((568 * Number(row.value)) / max) * u;
    if (w > 0)
      d.box(76, y + 18, w, Math.min(23, span * 0.23), d.gradient(76, 0, 76 + w, 0, c + 'bb', c), 13);
  }
  d.line(75, 799, 645, 799, ink, 1.4, 0.17);
  d.text(
    config?.context ?? d.tr('Each value keeps its source condition.', '每一项降幅都绑定原文中的条件。'),
    360,
    853,
    24,
    soft,
    'center',
    570,
    575,
  );
}
export function timeline(d: Paint, art: View<'timeline'>, p: number, override?: number) {
  const { a, b, ink, soft } = d.theme;
  mesh(d);
  const ratio = Number(art.observed) / (Number(art.observed) + Number(art.forecast));
  const now = 64 + 592 * ratio;
  const progress = override ?? ramp(p, 0.06, 0.79);
  const x = 64 + 592 * progress;
  const point = (u: number): Point => [
    64 + 592 * u,
    626 - 112 * u - 22 * Math.sin(u * 5.44) + 27 * Math.sin(u * 9.18 + 0.4),
  ];
  d.box(64, 462, 592 * ratio, 266, b, 10, 0.11);
  d.box(now, 462, 592 * (1 - ratio), 266, a, 10, 0.08);
  for (let j = 0; j < 2; j++) {
    const cx = j ? 657 : 64,
      align = j ? 'right' : 'left';
    d.text(j ? d.tr('Forecast', '预测') : d.tr('Observed', '观测'), cx, 366, 26, ink, align, 600, 268);
    d.text((j ? art.forecast : art.observed) + ' ' + art.unit, cx, 435, 58, j ? a : b, align, 790, 270);
  }
  d.line(64, 729, 656, 729, ink, 2, 0.42);
  for (let k = 0; k <= 20; k++)
    d.line(64 + k * 29.6, 730, 64 + k * 29.6, k % 5 ? 739 : 748, soft, 2, 0.65);
  const intervals = Math.max(
    14,
    Math.min(110, Math.ceil((Number(art.observed) + Number(art.forecast)) * 2)),
  );
  const count = Math.floor(intervals * ratio);
  const paths = [0, 1, -1];
  for (const dir of paths) {
    const points: Point[] = [];
    for (let i = 0; i <= 48; i++) {
      const u = lerp(ratio, 1, i / 48);
      const [xx, y] = point(u);
      points.push([xx, y + dir * 84 * (i / 48) ** 1.55]);
    }
    d.group(() => {
      d.ctx.setLineDash([8, 10]);
      d.path(points, a, 3, dir ? 0.36 : 0.57);
    });
  }
  d.path(
    Array.from({ length: 61 }, (_, i) => point((ratio * i) / 60)),
    b,
    4,
    0.44,
  );
  const n = 100;
  for (let i = 0; i < Math.floor(progress * n); i++) {
    const t = i / n;
    d.line(...point(t), ...point(t + 1 / n), t > ratio ? a : b, 5, 0.98);
  }
  for (let j = 0; j <= count; j++) {
    const u = j / intervals;
    d.dot(...point(u), 4.7, b, u <= progress ? 1 : 0.24);
  }
  d.line(now, 464, now, 758, ink, 2);
  d.label(d.tr('Now', '现在'), clamp(now, 101, 614), 776, 22, '#071c27', ink);
  d.halo(...point(progress), 36, ink, 0.42);
  d.dot(...point(progress), 9.7, ink);
  d.line(x, point(progress)[1] + 11, x, 728, ink, 1.5, 0.29);
  d.text(
    progress > ratio
      ? d.tr('The future is still unknown.', '这时还看不到真实未来。')
      : d.tr('Only the past is visible.', '能看到的只有过去。'),
    360,
    867,
    33,
    ink,
    'center',
    730,
    620,
  );
}
export function windows(d: Paint, art: View<'windows'>, p: number, t: number) {
  const { a, b, ink, soft } = d.theme;
  mesh(d);
  const { length, size, stride, pad } = art;
  const count = patchCount(length, size, stride, pad);
  const span = Math.min(length + (pad ? stride : 0), Math.max(10, size + 2 * stride));
  const unit = 584 / Math.max(1, span - 1);
  const offset = stride * ramp(p, 0.06, 0.46);
  const coord = (i: number): Point => [
    68 + i * unit,
    532 -
      43 * Math.sin(i * 0.41 + 0.22) -
      16 * Math.cos(i * 0.7 + 0.08 * t) +
      20 * Math.sin(1 + i * 0.94),
  ];
  d.text(d.tr('WINDOW', '窗口长度'), 59, 356, 20, soft, 'left', 650, 171);
  d.text(String(size), 59, 422, 59, ink, 'left', 770, 170);
  d.text(d.tr('STRIDE', '滑动步长'), 360, 356, 20, soft, 'center', 650, 184);
  d.text(String(stride), 360, 422, 59, b, 'center', 770, 171);
  d.text(d.tr('PATCHES', '分段数'), 658, 356, 20, soft, 'right', 650, 169);
  d.text(String(count), 658, 422, 60, a, 'right', 770, 181);
  d.clip(41, 438, 637, 254, 15, () => {
    for (let i = 0; i < span; i += Math.max(1, Math.floor(span / 35)))
      d.line(coord(i)[0], 447, coord(i)[0], 649, ink, 1, 0.05);
    for (const [x, c] of [
      [0, b],
      [offset, a],
    ] as const) {
      const left = 68 + (x - 0.43) * unit;
      const w = unit * (size - 0.14);
      d.box(left, 445 + x * 0.19, w, 195, c, 13, 0.115);
      d.box(left, 445 + x * 0.19, w, 195, c, 13, 0.9, 2.8);
    }
    const steps = Math.min(span, 175);
    d.path(
      Array.from({ length: steps }, (_, i) => coord((i * (span - 1)) / (steps - 1))),
      ink,
      3.1,
    );
    for (let j = 0; j < span; j += Math.max(1, Math.floor(span / 58))) {
      d.dot(
        ...coord(j),
        span < 40 ? 6.1 : 3.9,
        j >= offset && j < offset + size ? a : j < size ? b : ink,
      );
    }
  });
  d.text(d.tr('Input', '输入长度') + '  ' + length, 59, 707, 24, ink, 'left', 670, 254);
  d.text(
    pad ? d.tr('Pad one stride', '补一个步长') : d.tr('No padding', '末尾不补齐'),
    653,
    707,
    24,
    b,
    'right',
    670,
    305,
  );
  const cols = Math.min(21, count),
    total = Math.min(count, 63);
  const rowCount = Math.ceil(total / cols);
  const cell = 598 / cols;
  for (let i = 0; i < total; i++) {
    const col = i % cols,
      row = Math.floor(i / cols),
      u = clamp(2.2 + ramp(p, 0.16, 0.87) * total - i);
    const x = 60 + cell * col,
      y = 735 + row * (87 / rowCount);
    const w = cell * 0.85,
      h = Math.min(37, 70 / rowCount);
    const c = pad && i === count - 1 ? d.theme.warm : i % 2 ? b : a;
    d.box(x, y, w, h, c, 4, 0.12 + 0.8 * u);
    if (cols < 10) d.line(x + 5, y + h / 2, x + w - 5, y + h / 2, d.theme.base, 2, 0.4 * u);
  }
  if (count > total)
    d.text(
      d.tr('First ' + total + ' shown', '仅示前 ' + total + ' 段'),
      360,
      837,
      18,
      soft,
      'center',
      600,
      500,
    );
  const formula = `⌊(${length} − ${size}) / ${stride}⌋ + ${pad ? 2 : 1} = ${count}`;
  d.text(formula, 360, 880, 34, ink, 'center', 690, 598);
}
export function flow(d: Paint, art: View<'flow'>, p: number, t: number) {
  const { ink, a, b } = d.theme;
  mesh(d);
  const n = art.steps.length,
    span = Math.min(179, 520 / n);
  const top = 590 - (n - 1) * span * 0.5;
  const cursor = ramp(p, 0, 0.85) * n;
  for (const [i, label] of art.steps.entries()) {
    const y = top + i * span;
    const u = easeOut(cursor - i + 0.85),
      active = Math.floor(clamp(cursor, 0, n - 0.01)) === i;
    const color = i % 2 ? b : a;
    if (i < n - 1) {
      const dist = span - 100;
      d.line(360, y + 45, 360, y + span - 54, ink, 2, 0.45);
      d.arrow(360, y + 45, 360, y + span - 54, color, 3, 10, u);
      if (u) d.dot(360, y + 46 + dist * ((t * 0.8 + i * 0.13) % 1), 4, color, u);
    }
    d.fade(0.45 + u * 0.55, () => {
      d.box(70, y - 46, 580, 92, '#061924', 18, 0.78);
      d.box(70, y - 46, 580, 92, color, 18, active ? 0.17 : 0.06);
      d.box(70, y - 46, 580, 92, color, 18, active ? 1 : 0.42, active ? 3 : 1.5);
      d.dot(117, y, 24, color);
      d.text(String(i + 1), 117, y + 9, 26, '#081d29', 'center', 770);
      d.text(label, 163, y + 12, 34, ink, 'left', 720, 455);
    });
  }
  d.text(
    d.tr('Order in the selected text', '按所选文字出现顺序绘制'),
    360,
    881,
    23,
    d.theme.soft,
    'center',
    550,
  );
}

function focusBlock(
  d: Paint,
  text: string,
  highlight: string | undefined,
  p: number,
  y: number,
  h: number,
  px: number,
) {
  const { ink, a } = d.theme;
  const lines = d.wrap(text, 535, px, 540);
  const step = px * 1.54;
  const capacity = Math.max(1, Math.floor(h / step));
  const target = highlight ? lines.findIndex((t) => t.includes(highlight)) : -1;
  const offset = Math.max(
    0,
    Math.min(
      lines.length - capacity,
      target < 0
        ? Math.floor(ramp(p, 0.18, 0.95) * (lines.length - capacity) + 0.5)
        : target - Math.floor(capacity / 2),
    ),
  );
  const rows = lines.slice(offset, offset + capacity);
  const current = target < 0 ? Math.min(rows.length - 1, Math.floor(p * rows.length)) : target - offset;
  const top = y + (h - rows.length * step) / 2 + px;
  for (const [i, line] of rows.entries()) {
    const baseline = top + step * i;
    if (i === current) {
      const w = Math.min(d.width(line, px, 540) + 15, 558);
      d.box(83, baseline - px, w, px * 1.31, a, 5, 0.19);
      d.box(71, baseline - px, 4, px * 1.31, a, 2);
    }
    d.text(line, 91, baseline, px, i === current ? a : ink, 'left', 540, 540, i === current ? 1 : 0.85);
  }
  if (lines.length > capacity) {
    const len = (h * capacity) / lines.length;
    d.box(648, y, 4, h, ink, 2, 0.16);
    d.box(648, y + ((h - len) * offset) / (lines.length - capacity), 4, len, a, 2, 0.8);
  }
}
export function passage(d: Paint, e: Evidence, art: View<'passage'>, p: number) {
  const { a, ink, soft } = d.theme;
  panel(d);
  d.text(
    e.kind === 'note' ? d.tr('READING NOTE', '读文笔记') : d.tr('SOURCE EXCERPT', '原文选段'),
    79,
    388,
    21,
    a,
    'left',
    730,
    350,
  );
  d.text(e.label, 642, 388, 22, soft, 'right', 650, 217);
  d.line(75, 419, 645, 419, ink, 1, 0.3);
  focusBlock(d, e.text, art.focus, p, 449, 376, /[\u3400-\u9fff]/.test(e.text) ? 34 : 30);
  d.box(78, 850, 562, 4, ink, 3, 0.14);
  d.box(78, 850, 562 * p, 4, a, 3, 0.83);
}
export function metric(d: Paint, art: View<'metric'>, e: Evidence, p: number, t: number) {
  const { a, ink, b } = d.theme;
  const u = easeOut(p / 0.41);
  d.halo(360, 542, 266, b, 0.18);
  for (let i = 0; i < 84; i++) {
    const angle = (i / 84) * Math.PI * 2 + t * 0.052;
    const w = i % 7 === 0 ? 16 : 8;
    d.line(
      360 + Math.sin(angle) * 180,
      525 - Math.cos(angle) * 180,
      360 + Math.sin(angle) * (180 + w),
      525 - Math.cos(angle) * (180 + w),
      i % 7 ? a : b,
      3,
      i / 84 < u ? 0.72 : 0.1,
    );
  }
  d.dot(360, 525, 157, ink, 0.05);
  d.dot(360, 525, 159, a, 0.27, 1.5);
  d.text(art.value, 360, art.unit ? 536 : 561, 103 + 10 * u, ink, 'center', 780, 306);
  if (art.unit) d.text(art.unit, 360, 606, 51, a, 'center', 780, 246);
  d.box(52, 748, 616, 136, '#030a12', 24, 0.25);
  focusBlock(d, e.text, art.value, p, 760, 116, 25);
}
