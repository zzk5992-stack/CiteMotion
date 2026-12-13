import type { Story } from '../core/story.ts';
import { clamp } from '../core/time.ts';

export const palettes = {
  lagoon: {
    base: '#081d28',
    mid: '#0c3943',
    ink: '#f2faf7',
    soft: '#abcbd0',
    a: '#cbff73',
    b: '#55dfcc',
    warm: '#ffb479',
  },
  violet: {
    base: '#18162c',
    mid: '#37305d',
    ink: '#fcf7ff',
    soft: '#c4bddb',
    a: '#e4c2ff',
    b: '#65e5d1',
    warm: '#ffbe88',
  },
  ember: {
    base: '#281a29',
    mid: '#582932',
    ink: '#fff8ee',
    soft: '#ecc7ba',
    a: '#ffcf73',
    b: '#ff846b',
    warm: '#8de5ce',
  },
  blue: {
    base: '#0e1a34',
    mid: '#183265',
    ink: '#f5faff',
    soft: '#b1cbea',
    a: '#92e8ff',
    b: '#c7adff',
    warm: '#ffe382',
  },
};
export type Ctx = CanvasRenderingContext2D;
export type Color = string | CanvasGradient;
export type Point = [number, number];
type Align = 'left' | 'right' | 'center';
export type Font = 'ui' | 'mono';
const metrics = new Map<string, number>();
export function clearTextCache() {
  metrics.clear();
}
const family =
  ' "Manrope", "CiteMotion CJK", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", "Arial", sans-serif';
const mono = ' "IBM Plex Mono", "Menlo", "Consolas", "PingFang SC", "Noto Sans CJK SC", monospace';
export function typeface(size: number, weight: number, mode: Font = 'ui') {
  return (
    (mode === 'mono' ? 500 : weight) + ' ' + size.toFixed(2) + 'px' + (mode === 'mono' ? mono : family)
  );
}
export class Paint {
  ctx: Ctx;
  theme: (typeof palettes)[Story['palette']];
  zh: boolean;
  constructor(ctx: Ctx, s: Story) {
    this.ctx = ctx;
    this.theme = palettes[s.palette];
    this.zh = s.lang === 'zh';
  }
  tr(en: string, zh: string) {
    return this.zh ? zh : en;
  }
  group(draw: () => void) {
    this.ctx.save();
    try {
      draw();
    } finally {
      this.ctx.restore();
    }
  }
  fade(a: number, draw: () => void) {
    if (a <= 0) return;
    this.group(() => {
      this.ctx.globalAlpha *= clamp(a);
      draw();
    });
  }
  move(x: number, y: number, draw: () => void, angle = 0, scale = 1) {
    this.group(() => {
      this.ctx.translate(x, y);
      if (angle) this.ctx.rotate(angle);
      if (scale !== 1) this.ctx.scale(scale, scale);
      draw();
    });
  }
  clip(x: number, y: number, w: number, h: number, r: number, draw: () => void) {
    this.group(() => {
      this.ctx.beginPath();
      this.ctx.roundRect(x, y, w, h, r);
      this.ctx.clip();
      draw();
    });
  }
  gradient(x: number, y: number, u: number, v: number, ...colors: string[]) {
    const g = this.ctx.createLinearGradient(x, y, u, v);
    colors.forEach((c, i) => g.addColorStop(i / (colors.length - 1), c));
    return g;
  }
  halo(x: number, y: number, r: number, c: string, a = 0.3) {
    const g = this.ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, c);
    g.addColorStop(1, c + '00');
    this.dot(x, y, r, g, a);
  }
  private paint(c: Color, a: number, stroke: number) {
    const g = this.ctx,
      opacity = g.globalAlpha;
    g.globalAlpha *= clamp(a);
    if (stroke > 0) {
      g.lineWidth = stroke;
      g.strokeStyle = c;
      g.stroke();
    } else {
      g.fillStyle = c;
      g.fill();
    }
    g.globalAlpha = opacity;
  }
  box(x: number, y: number, w: number, h: number, c: Color, r = 0, a = 1, stroke = 0) {
    if (w <= 0 || h <= 0 || a <= 0) return;
    this.ctx.beginPath();
    this.ctx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
    this.paint(c, a, stroke);
  }
  dot(x: number, y: number, r: number, c: Color, a = 1, stroke = 0) {
    if (r <= 0 || a <= 0) return;
    this.ctx.beginPath();
    this.ctx.arc(x, y, r, 0, Math.PI * 2);
    this.paint(c, a, stroke);
  }
  ellipse(x: number, y: number, rx: number, ry: number, c: Color, a = 1) {
    this.ctx.beginPath();
    this.ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    this.paint(c, a, 0);
  }
  path(pts: Point[], c: Color, width = 0, a = 1) {
    if (pts.length < 2 || a <= 0) return;
    const g = this.ctx;
    g.beginPath();
    g.moveTo(...pts[0]);
    for (const p of pts.slice(1)) g.lineTo(...p);
    if (!width) g.closePath();
    this.paint(c, a, width);
  }
  line(x: number, y: number, x2: number, y2: number, c: Color, w = 2, a = 1) {
    this.path(
      [
        [x, y],
        [x2, y2],
      ],
      c,
      w,
      a,
    );
  }
  arrow(x: number, y: number, x2: number, y2: number, c: Color, w = 2, size = 10, a = 1) {
    this.line(x, y, x2, y2, c, w, a);
    const angle = Math.atan2(y2 - y, x2 - x);
    for (const sign of [-1, 1]) {
      const t = angle + sign * 0.58;
      this.line(x2, y2, x2 - Math.cos(t) * size, y2 - Math.sin(t) * size, c, w, a);
    }
  }
  width(s: string, px: number, weight = 650, font: Font = 'ui') {
    const f = typeface(px, weight, font);
    const key = f + ' ' + s;
    const saved = metrics.get(key);
    if (saved !== undefined) return saved;
    if (metrics.size > 8000) metrics.clear();
    this.ctx.font = f;
    const w = this.ctx.measureText(s).width;
    metrics.set(key, w);
    return w;
  }
  text(
    s: string,
    x: number,
    y: number,
    px: number,
    c: Color = this.theme.ink,
    align: Align = 'left',
    weight = 650,
    limit = 710,
    a = 1,
    font: Font = 'ui',
  ) {
    if (!s || a <= 0) return;
    const g = this.ctx,
      alpha = g.globalAlpha;
    const size = px * Math.min(1, limit / Math.max(1, this.width(s, px, weight, font)));
    g.font = typeface(size, weight, font);
    g.textAlign = align;
    g.textBaseline = 'alphabetic';
    g.fillStyle = c;
    g.globalAlpha *= clamp(a);
    g.fillText(s, x, y);
    g.globalAlpha = alpha;
  }
  label(
    s: string,
    x: number,
    y: number,
    px = 20,
    c = this.theme.a,
    background = this.theme.base,
    maxw = 400,
  ) {
    const w = Math.min(maxw, this.width(s, px, 750) + 32);
    this.box(x - w / 2, y - (px + 20) / 2, w, px + 20, background, (px + 20) / 2, 0.97);
    this.text(s, x, y + px * 0.35, px, c, 'center', 750, w - 22);
  }
  wrap(text: string, width: number, px: number, weight: number) {
    const words = text.match(/(?:[a-zA-Z0-9_][a-zA-Z0-9%,.+'’\-_/]*)|./gu) ?? [];
    const lines: string[] = [];
    let line = '';
    for (const item of words) {
      if (line && this.width(line + item, px, weight) > width && !/^[，、。；！：？,.!?:)]/.test(item)) {
        lines.push(line.trim());
        line = '';
      }
      line += item;
    }
    if (line.trim()) lines.push(line.trim());
    return lines.filter(Boolean);
  }
  fit(
    text: string,
    maxWidth: number,
    startPx: number,
    minimum: number,
    maxLines: number,
    weight = 700,
    balance = true,
  ) {
    let size = startPx,
      lines = this.wrap(text, maxWidth, size, weight);
    while (lines.length > maxLines && size > minimum) {
      size -= 2;
      lines = this.wrap(text, maxWidth, size, weight);
    }
    if (balance && lines.length === 2) {
      const tokens = text.match(/(?:[a-zA-Z0-9_][a-zA-Z0-9%,.+'’\-_/]*)|./gu) ?? [];
      let score = Infinity;
      for (let i = 1; i < tokens.length; i++) {
        const l = tokens.slice(0, i).join('').trim(),
          r = tokens.slice(i).join('').trim();
        if (!l || !r || /^[，、。；！：？,.!?:)]/.test(r)) continue;
        const a = this.width(l, size, weight),
          b = this.width(r, size, weight);
        if (Math.max(a, b) > maxWidth + 2) continue;
        const cost =
          Math.abs(a - b) -
          (/[，、。？！：:,!?]$/.test(l) ? maxWidth * 0.23 : 0) +
          (/[的在把与和为]$/.test(l) ? 110 : 0);
        if (cost < score) {
          score = cost;
          lines = [l, r];
        }
      }
    }
    if (lines.length > maxLines) {
      // Preserve the full wording even for long identifiers, shrinking the final line if necessary.
      lines = [...lines.slice(0, maxLines - 1), lines.slice(maxLines - 1).join(this.zh ? '' : ' ')];
    }
    return { size, lines };
  }
}
export function random(seed: number) {
  let n = seed >>> 0;
  return () => {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0;
    return n / 4294967296;
  };
}
