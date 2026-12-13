import { ablation, changes, combine, parallelValues, valueRange } from '../core/patterns.ts';
import { clamp, easeOut, lerp, ramp } from '../core/time.ts';
import { Paint, type Point, random } from './paint.ts';
import { bars } from './diagrams.ts';
import type { Evidence } from '../core/story.ts';

export function matched(d: Paint, e: Evidence, p: number, kind: 'ablation' | 'paired') {
  const experiment = kind === 'ablation' ? ablation(e.text) : undefined;
  const pair = kind === 'paired' ? parallelValues(e.text) : undefined;
  if (!experiment && !pair) return;
  const rows = experiment
    ? [
        { label: d.tr('With', '加入'), value: experiment.first },
        { label: d.tr('Without', '去掉'), value: experiment.second },
      ]
    : [
        { label: pair!.a, value: pair!.first },
        { label: pair!.b, value: pair!.second },
      ];
  bars(
    d,
    'compare',
    e,
    {
      kind: 'compare',
      metric: (experiment ?? pair)!.label,
      unit: '%',
      context: experiment?.setting ?? d.tr('Values in source order', '依原文顺序逐项对应'),
      rows,
    },
    p,
  );
}
export function changePlot(d: Paint, e: Evidence, p: number) {
  const rows = changes(e.text);
  if (!rows) return;
  const { a, b, ink, soft } = d.theme;
  d.text(d.tr('FROM', '起点'), 75, 366, 24, soft);
  d.text(d.tr('TO', '终点'), 647, 366, 24, soft, 'right');
  for (const [i, r] of rows.entries()) {
    const center = rows.length === 1 ? 570 : 477 + i * 252,
      c = i ? b : a;
    const f = ramp(p, 0.055 + i * 0.24, 0.55 + i * 0.24);
    const start = Number(r.first),
      end = Number(r.second);
    d.box(55, center - 85, 610, 231, '#031625', 22, 0.44);
    d.text(r.label, 359, center - 38, 27, ink, 'center', 680, 526);
    d.text(r.first + '%', 88, center + 38, 51, ink, 'left', 760, 226);
    d.text(r.second + '%', 632, center + 38, 51, c, 'right', 760, 226, 0.34 + 0.66 * f);
    d.arrow(318, center + 17, 336 + 65 * f, center + 17, c, 4, 14, 0.4 + f * 0.6);
    d.box(88, center + 87, 544, 9, ink, 5, 0.16);
    const x0 = 88 + (544 * start) / 100,
      x1 = 88 + (544 * lerp(start, end, f)) / 100;
    d.dot(x0, center + 91, 8, ink, 0.87, 3);
    d.line(x0, center + 91, x1, center + 91, c, 6);
    d.dot(x1, center + 91, 10, c);
    d.halo(x1, center + 91, 33, c, 0.24);
  }
  d.text(d.tr('Common scale  ·  0–100%', '同一比例尺  ·  0–100%'), 360, 899, 23, soft, 'center');
}
export function boundRange(d: Paint, e: Evidence, p: number) {
  const v = valueRange(e.text);
  if (!v) return;
  const { ink, a, b, soft } = d.theme;
  d.label(v.often ? d.tr('Often', '往往') : d.tr('Sometimes', '有时'), 360, 407, 32, d.theme.base, b);
  d.text(v.first + '% – ' + v.second + '%', 360, 572, 96, a, 'center', 770, 607);
  const f = ramp(p, 0.1, 0.64);
  d.box(64, 654, 592, 23, ink, 11, 0.12);
  d.box(64 + 5.92 * Number(v.first), 654, 5.92 * (Number(v.second) - Number(v.first)) * f, 23, b, 11);
  for (const val of [Number(v.first), lerp(Number(v.first), Number(v.second), f)]) {
    d.dot(64 + val * 5.92, 665.5, 16, a);
  }
  for (let i = 0; i <= 10; i++) {
    const x = 64 + i * 59.2;
    d.line(x, 698, x, i % 5 ? 705 : 716, soft, 2, 0.67);
    if (i % 5 === 0) d.text(i * 10 + '%', x, 754, 23, soft, 'center');
  }
  d.text(
    d.tr('The frequency qualifier matters.', '注意原文限定了出现频率。'),
    360,
    852,
    29,
    ink,
    'center',
    650,
    616,
  );
}
export function combinePlot(d: Paint, e: Evidence, p: number, t: number) {
  const m = combine(e.text);
  if (!m) return;
  const { a, b, ink, warm } = d.theme;
  const n = m.inputs.length;
  const colors = [a, b, warm, ink];
  const slot = 492 / n;
  const y0 = 608 - ((n - 1) * slot) / 2;
  d.text(d.tr('Inputs', '多路输入'), 58, 351, 24, ink);
  for (let i = 0; i < n; i++) {
    const y = y0 + i * slot;
    const u = easeOut((p - i * 0.092) / 0.36);
    const c = colors[i];
    d.box(51, y - 46, 295, 92, c, 17, 0.1 + 0.09 * u);
    d.box(51, y - 46, 295, 92, c, 17, 0.5 + 0.45 * u, 1.5);
    const { lines, size } = d.fit(m.inputs[i], 258, 29, 21, 2, 700);
    lines.forEach((line, j) =>
      d.text(
        line,
        199,
        y + (j - (lines.length - 1) / 2) * size + size * 0.35,
        size,
        ink,
        'center',
        700,
        258,
        0.48 + 0.52 * u,
      ),
    );
    const point = (q: number): Point => [350 + 194 * q, lerp(y, 608, ramp(q, 0, 1))];
    d.path(
      Array.from({ length: 31 }, (_, j) => point(j / 30)),
      c,
      2,
      0.44,
    );
    for (let j = 0; j < 3; j++) {
      const phase = (j / 3 + t * 0.43 + i * 0.2) % 1;
      d.dot(...point(phase), 5, c, u);
    }
  }
  d.halo(560, 608, 127, b, 0.25);
  for (let i = 0; i < 3; i++) d.dot(564, 608, 79 + Math.sin(t * 1.7 + 1.5 * i) * 12, colors[i], 0.3, 2);
  d.dot(564, 608, 70, d.theme.base);
  d.text(d.tr('Merge', '合并'), 564, 620, 31, ink, 'center', 750, 119);
  d.text(
    d.tr('Input groups named by the authors', '按论文列举的输入分组'),
    360,
    890,
    24,
    d.theme.soft,
    'center',
  );
}
export function freezePlot(d: Paint, p: number, t: number) {
  const { ink, a, b, soft } = d.theme;
  d.text(d.tr('Pretrained weights', '预训练权重'), 63, 399, 27, ink, 'left', 700, 335);
  d.text(d.tr('Low-rank update', '低秩更新'), 650, 399, 27, a, 'right', 700, 244);
  const r = random(59);
  const matrix = (cols: number, rows: number, x: number, y: number, fixed: boolean) => {
    for (let i = 0; i < rows; i++)
      for (let j = 0; j < cols; j++) {
        const u = r(),
          f = 0.5 + 0.5 * Math.sin(5 * t + 8 * u);
        const alpha = fixed ? 0.15 + 0.55 * u : 0.38 + 0.59 * f;
        d.box(x + j * 22, y + i * 22, 18, 18, fixed ? soft : a, 4, alpha);
      }
  };
  d.box(54, 455, 296, 296, ink, 20, 0.05);
  d.box(54, 455, 296, 296, b, 20, 0.75, 2);
  matrix(12, 12, 72, 474, true);
  d.text('+', 385, 627, 46, ink, 'center');
  d.fade(0.24 + 0.76 * ramp(p, 0.03, 0.37), () => {
    matrix(3, 12, 437, 474, false);
    d.text('×', 526, 627, 36, ink, 'center');
    d.move(548, 591, () => matrix(12, 3, 0, 0, false), 0, 0.5);
  });
  d.label(d.tr('Frozen', '固定'), 199, 795, 25, d.theme.base, b);
  d.label(d.tr('Trainable', '可训练'), 551, 795, 25, d.theme.base, a);
  d.text(
    d.tr('Schematic only  ·  dimensions omitted', '只示意哪些参数更新，不表示实际维度'),
    360,
    873,
    24,
    soft,
    'center',
    580,
    611,
  );
}
export function graphPlot(d: Paint, p: number, t: number, e: Evidence) {
  const actors = /pedestrians?|people|human|行人/i.test(e.text);
  const { a, b, soft, ink, warm } = d.theme;
  const pts: Point[] = [
    [166, 468],
    [312, 393],
    [564, 523],
    [385, 607],
    [144, 709],
    [570, 773],
    [333, 818],
  ];
  const pts2: Point[] = [];
  for (const [i, [x, y]] of pts.entries()) {
    const q: Point = [x + 24 * Math.cos(t * 0.63 + i), y + 27 * Math.sin(t * 0.93 + i * 1.25)];
    pts2.push(q);
    const path: Point[] = Array.from({ length: 12 }, (_, j) => [
      q[0] - (12 - j) * 6,
      q[1] - Math.cos(i) * 6 * (12 - j) - 17 * Math.sin(j * 0.21),
    ]);
    d.path(path, soft, 2, 0.4);
  }
  const edges = [
    [0, 1],
    [1, 3],
    [0, 3],
    [0, 4],
    [2, 3],
    [4, 6],
    [3, 4],
    [3, 6],
    [3, 5],
    [2, 5],
  ];
  for (const [i, [l, r]] of edges.entries()) {
    const x = pts2[l],
      y = pts2[r];
    const f = ramp(p, 0.015 * i, 0.23 + 0.018 * i);
    const u = (t * 0.48 + i * 0.38) % 1;
    d.line(...x, ...y, b, 3, 0.68 * f);
    d.dot(lerp(x[0], y[0], u), lerp(x[1], y[1], u), 4.5, ink, f);
  }
  for (const [i, [x, y]] of pts2.entries()) {
    const c = i === 3 ? a : i === 0 ? warm : b;
    d.halo(x, y, 57, c, 0.35);
    d.dot(x, y, 28, c, 0.5, 2);
    d.dot(x, y, 22, d.theme.base);
    if (actors) {
      d.ellipse(x, y + 6, 13, 7, c);
      d.dot(x, y - 7, 8, c);
    } else d.dot(x, y, 11, c);
  }
  d.label(d.tr('Interaction graph', '交互关系图'), 360, 339, 23, d.theme.base, a);
  d.text(
    d.tr('Illustrative nodes and edges', '节点和连接均为示意'),
    360,
    887,
    23,
    soft,
    'center',
    550,
    595,
    clamp(0.55 + p),
  );
}
