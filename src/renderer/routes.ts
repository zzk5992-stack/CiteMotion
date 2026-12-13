/** All routes are constructed in a toy coordinate frame. No path comes from a trained model. */
import { clamp, easeOut, lerp, ramp } from '../core/time.ts';
import type { View } from '../core/story.ts';
import { Paint, random, type Point } from './paint.ts';

type Curve = [Point, Point, Point, Point];
const origin: Point = [360, 718];
const truth: Curve = [origin, [351, 610], [525, 609], [662, 590]];
export function cubic([a, b, c, d]: Curve, p: number): Point {
  const u = 1 - p;
  const f = (k: number) =>
    a[k] * u * u * u + 3 * b[k] * u * u * p + 3 * c[k] * p * p * u + d[k] * p * p * p;
  return [f(0), f(1)];
}
// Curves, the highlighted sign and the controls must share the same lane boundaries.
export function routeBands(count: number) {
  const left = Math.max(1, Math.round(count * 0.3));
  const right = count - left;
  const direction = (i: number) => (i < left ? 0 : i >= right ? 2 : 1);
  return { left, right, direction };
}
export function candidate(i: number, count: number): Curve {
  const { left, right, direction } = routeBands(count);
  const lane = direction(i);
  if (lane !== 1) {
    const sign = lane === 0 ? -1 : 1;
    const y = left === 1 ? 600 : lerp(520, 667, (i < left ? i : i - right) / (left - 1));
    return [origin, [360 + sign * 6, 635], [360 + sign * 174, y], [360 + sign * 302, y]];
  }
  const s = (i - left) / Math.max(1, count - 2 * left - 1);
  const x = lerp(260, 460, s);
  return [origin, [360 + (s - 0.5) * 17, 622], [x, 514], [x, 392 + 10 * Math.sin(i * 4)]];
}
export function routeRanking(count: number) {
  const scored = Array.from({ length: count }, (_, i) => {
    const curve = candidate(i, count);
    let total = 0;
    for (let j = 1; j <= 12; j++) {
      const [x, y] = cubic(curve, j / 12);
      const [u, v] = cubic(truth, j / 12);
      total += Math.hypot(x - u, y - v);
    }
    return { i, dist: total / 12 };
  });
  return scored.sort((a, b) => a.dist - b.dist).map((s) => s.i);
}
function line(d: Paint, points: Curve, p: number, color: string, stroke: number, alpha = 1) {
  const n = 32;
  d.path(
    Array.from({ length: n + 1 }, (_, i) => cubic(points, (p * i) / n)),
    color,
    stroke,
    alpha,
  );
}
function tree(d: Paint, x: number, y: number, r: number) {
  d.ellipse(x + 4, y + 7, r * 1.21, r * 1.16, '#021627', 0.72);
  d.dot(x, y, r, '#10464a');
  for (const [i, [dx, dy, c]] of (
    [
      [-0.44, 0.17, '#19635c'],
      [0.28, 0.31, '#157567'],
      [0.31, -0.35, '#288877'],
      [-0.29, -0.45, '#35947a'],
    ] as [number, number, string][]
  ).entries()) {
    d.dot(x + r * dx, y + r * dy, r * (0.63 - i * 0.018), c);
  }
  d.ellipse(x - r * 0.33, y - r * 0.68, r * 0.3, r * 0.15, '#c3f994', 0.32);
}
function street(d: Paint, t: number) {
  d.box(-80, 245, 880, 770, '#132e3e');
  d.box(-30, 493, 780, 209, '#193649');
  d.box(228, 311, 264, 642, '#193649');
  const rand = random(398);
  for (let i = 0; i < 150; i++) d.dot(rand() * 720, 327 + rand() * 584, 1.1, '#dceff9', 0.09);
  for (let i = 0; i < 38; i++) {
    let x = i * 20;
    if (x < 137 || x >= 569) d.line(x, 598, x + 10, 598, '#d69470', 2, 0.78);
    if (x < 404 || x >= 789) d.line(360, x, 360, x + 12, '#efae79', 2, 0.6);
  }
  for (let i = 0; i < 10; i++) {
    const x = 241 + i * 25,
      y = 510 + i * 19.4;
    for (const off of [432, 723]) d.box(x, off, 13, 46, '#acbfcd', 2, 0.26);
    for (const off of [164, 513]) d.box(off, y, 43, 10, '#acbfcd', 2, 0.28);
  }
  for (const dx of [-1, 1])
    for (const dy of [-1, 1]) {
      d.move(360, 598, () => {
        d.ctx.scale(dx, dy);
        d.box(133, 107, 330, 270, '#9bbec0', 37, 0.8);
        d.box(136, 110, 326, 268, '#335866', 36);
        d.box(166, 141, 271, 238, '#113844', 28);
        for (let j = 0; j < 7; j++) {
          d.line(173 + 36 * j, 111, 173 + 36 * j, 140, '#132f39', 1.5, 0.7);
          d.line(136, 151 + 36 * j, 167, 151 + 36 * j, '#132f39', 1.5, 0.7);
        }
        d.box(207, 175, 254, 214, '#061824', 14);
        d.box(217, 170, 254, 204, '#52727b', 12);
        d.box(223, 176, 242, 196, '#1c3b4c', 10);
        for (let i = 0; i < 4; i++)
          for (let j = 0; j < 6; j++) {
            const bright = rand() > 0.55;
            d.box(
              232 + i * 34,
              190 + j * 31,
              24,
              18,
              bright ? '#8baeff' : '#1e5568',
              4,
              bright ? 0.42 : 0.6,
            );
            if (rand() > 0.81) d.box(238 + i * 34, 193 + j * 31, 10, 10, '#ffd574', 2, 0.9);
          }
        d.box(253, 223, 79, 75, '#0b2836', 6);
        for (let k = 0; k < 7; k++) d.line(260, 232 + 8 * k, 322, 232 + 8 * k, '#487485', 3);
        for (let j = 0; j < 4; j++) tree(d, 195 + j * 59, 149, 19 + rand() * 8);
        for (let j = 0; j < 3; j++) tree(d, 176, 206 + j * 60, 20 + rand() * 9);
        d.halo(151, 126, 48, '#ffe79f', 0.44);
        d.dot(151, 126, 4.5, '#fff6ba');
      });
    }
  for (const [x, y, a] of [
    [-84 + ((t * 46) % 166), 658, 0],
    [786 - ((t * 56) % 179), 537, Math.PI],
  ]) {
    d.move(
      x,
      y,
      () => {
        d.box(-38, -16, 80, 37, '#001a26', 10, 0.5);
        d.box(-39, -22, 77, 37, '#182231', 11);
        d.box(-37, -23, 75, 36, a ? '#427f9c' : '#b07552', 10);
        d.box(-26, -21, 46, 31, '#102836', 8);
        d.box(-16, -21, 26, 30, a ? '#499bb4' : '#df8c55', 4);
        for (const q of [-17, 5]) {
          d.dot(32, q, 3.5, '#fff1cf');
          d.halo(33, q, 14, '#fff1cf', 0.26);
          d.dot(-35, q, 3, '#fc8463');
        }
      },
      a,
    );
  }
}
function person(d: Paint, x: number, y: number, t: number, color: string, size = 1, a = 0) {
  d.move(
    x,
    y,
    () => {
      d.ellipse(3, 3, 16, 7, '#081723', 0.66);
      const step = Math.sin(t * 8);
      for (const k of [-1, 1]) {
        d.path(
          [
            [k * 5, -16],
            [k * 6, -9],
            [k * 7, -2 + step * 4 * k],
          ],
          '#b4dae1',
          6,
        );
        d.line(k * 6, -2 + step * 4 * k, k * 10, step * 4 * k, '#eaecea', 4);
        d.line(k * 10, -29, k * 16, -18 - step * 4 * k, color, 6);
      }
      d.box(-11, -39, 22, 24, color, 7);
      d.box(-6, -31, 12, 13, '#0a3f4a', 3);
      d.box(-4, -28, 8, 2, '#5aa99d', 1);
      d.dot(0, -42, 8, '#fcbe82');
      d.ellipse(-1, -45, 9, 7, '#101830');
      d.line(-5, -48, 3, -49, '#426075', 2);
    },
    a,
    size,
  );
}
export type RouteInput = { selected?: number; reveal?: boolean };
export function routes(d: Paint, art: View<'routes'>, p: number, t: number, control?: RouteInput) {
  const { a, b, ink, warm } = d.theme;
  const count = art.count;
  const reveal =
    control?.reveal === undefined ? (art.reveal ? ramp(p, 0.13, 0.68) : 0) : Number(control.reveal);
  const best = routeRanking(count)[0],
    active = control?.selected;
  d.clip(0, 293, 720, 626, 0, () => {
    street(d, t);
    for (let i = 0; i < 9; i++) {
      const y = 897 - i * 22.4;
      if (i) d.line(360, y + 22, 360, y, a, 4, 0.72);
      d.dot(360, y, 4.2, a);
    }
    for (let i = 0; i < count; i++) {
      const curve = candidate(i, count);
      const f = control || art.reveal ? 1 : 0.66 + 0.34 * easeOut((p - 0.003 * i) / 0.25);
      const light =
        (0.58 + 0.17 * Math.sin(1.72 * i + 1.6 * t)) * (1 - 0.8 * reveal) * (active == null ? 1 : 0.42);
      line(d, curve, f, b, 2.5, light);
      const [x, y] = cubic(curve, f);
      d.dot(x, y, 4, b, light + 0.15);
      const u = ((0.213 * t + i * 0.167) % 1) * f;
      const [dx, dy] = cubic(curve, u);
      d.dot(dx, dy, 3.2, ink, light);
    }
    if (active !== undefined && active >= 0 && active < count) {
      const curve = candidate(active, count),
        [x, y] = curve[3];
      line(d, curve, 1, warm, 6);
      d.halo(x, y, 25, warm);
      d.dot(x, y, 8, warm);
      d.label('#' + (active + 1), clamp(x, 65, 655), y - 32, 23, '#112836', warm);
    }
    if (reveal > 0) {
      line(d, truth, reveal, ink, 4.5);
      for (let j = 1; j <= 12; j++) if (reveal >= j / 12) d.dot(...cubic(truth, j / 12), 4.7, ink);
      const r = ramp(reveal, 0.82, 1);
      if (r > 0) {
        const curve = candidate(best, count);
        line(d, curve, 1, a, 6, r);
        d.dot(...curve[3], 8, a, r);
      }
    }
    d.halo(...origin, 72, a, 0.37);
    d.dot(...origin, 31 + Math.sin(t * 3.8) * 7, a, 0.63, 2);
    d.dot(...origin, 6, a);
    person(d, ...cubic(truth, reveal), t, a, 1.28);
    person(d, 138, 516 + ((32 * t + 17) % 179), t + 0.86, warm, 0.78);
    person(d, 491, 454 - ((t * 34) % 125), t, '#88baff', 0.76);
    person(d, 510 + ((28 * t + 32) % 160), 741, t, '#d6a3ff', 0.82);
    d.box(0, 293, 720, 154, d.gradient(0, 293, 0, 447, d.theme.base, d.theme.base + '00'));
    d.box(0, 777, 720, 142, d.gradient(0, 777, 0, 919, d.theme.base + '00', d.theme.base));
  });
  if (reveal > 0) {
    d.label(
      reveal > 0.9
        ? d.tr('Closest in hindsight', '对照真值后的最近路线') + '  #' + (best + 1)
        : d.tr('Reveal the future', '揭晓示意未来'),
      360,
      342,
      24,
      '#0a2830',
      a,
    );
  } else {
    const options = [d.tr('Left', '左转'), d.tr('Ahead', '直走'), d.tr('Right', '右转')];
    const { left, right, direction } = routeBands(count);
    const lanes = left === right ? [0, 2] : [0, 1, 2];
    const highlighted =
      active !== undefined ? direction(active) : lanes[(Math.floor(t * 0.85) + 1) % lanes.length];
    for (const [i, [x, y]] of [
      [106, 461],
      [360, 351],
      [612, 461],
    ].entries()) {
      if (!lanes.includes(i)) continue;
      const hot = highlighted === i;
      d.label(
        options[i],
        x,
        y + Math.sin(t * 2 + i) * 3,
        23,
        hot ? d.theme.base : ink,
        hot ? a : '#0a2534',
      );
    }
  }
}
