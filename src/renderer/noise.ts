import { clamp, lerp, ramp } from '../core/time.ts';
import type { View } from '../core/story.ts';
import { Paint, random } from './paint.ts';

const W = 256,
  H = 184;
type Raster = { ctx: CanvasRenderingContext2D; image: CanvasImageSource };
let create: ((w: number, h: number) => Raster) | undefined;
export function configureRaster(make: (w: number, h: number) => Raster) {
  create = make;
  surface = undefined;
}
let surface: Raster | undefined;
let pixels: ImageData | undefined;
let field: { source: Float32Array; noise: Float32Array } | undefined;

/** A synthetic landscape, fixed Gaussian samples and the closed-form forward marginal. */
export function mixPixel(value: number, z: number, amount: number) {
  const alpha = clamp(1 - amount);
  return Math.sqrt(alpha) * value + Math.sqrt(1 - alpha) * z;
}
function mountainField() {
  const source = new Float32Array(W * H * 3),
    noise = new Float32Array(W * H * 3);
  const rand = random(4727);
  const gaussian = () =>
    Math.sqrt(-2 * Math.log(Math.max(0.00001, rand()))) * Math.cos(2 * Math.PI * rand());
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const u = x / W,
        v = y / H;
      let rgb = [lerp(39, 241, v * 1.6), lerp(48, 145, v), lerp(100, 132, v)];
      const dist = Math.hypot(x - W * 0.67, y - H * 0.373);
      if (dist < 95) rgb = rgb.map((c, i) => lerp(c, [255, 171, 75][i], 0.57 * (1 - dist / 95) ** 1.7));
      if (v < 0.34 && rand() > 0.995) rgb = [255, 225, 196];
      if (dist < 28) rgb = [255, 229, 146];
      const back =
        0.485 + 0.055 * Math.sin(u * 25) + 0.029 * Math.cos(u * 38) + 0.017 * Math.cos(54 * u);
      if (v > back) rgb = [166, 74, 92];
      const ridge =
        0.69 -
        0.26 * Math.abs(Math.cos((u + 0.028) * 4.65)) +
        0.023 * Math.sin(u * 52) +
        0.015 * Math.sin(u * 93);
      if (v > ridge) rgb = [97, 53, 99];
      const front = 0.8 - 0.24 * Math.cos((u - 0.1) * 7.52) + Math.sin(u * 24) * 0.018;
      if (v > front) rgb = [39, 39, 76];
      if (v > 0.79) {
        const r = 0.58 + 0.4 * Math.sin(v * 401 + u * 12);
        rgb = [52 + 82 * r, 76 + 32 * r, 124 + 12 * r];
        if (Math.abs(u - 0.67) < 0.035 + rand() * (v - 0.75) * 0.77 && rand() > 0.25)
          rgb = [255, 172 + 48 * rand(), 103];
        if (u < 0.25 - (v - 0.79) * 1.2 || u > 0.89 + 0.055 * Math.sin(14 * v)) rgb = [34, 27, 60];
      }
      for (let c = 0; c < 3; c++) {
        const idx = (y * W + x) * 3 + c;
        source[idx] = clamp(rgb[c] / 127.5 - 1, -1, 1);
        noise[idx] = gaussian();
      }
    }
  return { source, noise };
}
function raster(amount: number) {
  field ??= mountainField();
  if (!surface) {
    if (create) surface = create(W, H);
    else {
      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      surface = { image: canvas, ctx: canvas.getContext('2d')! };
    }
    pixels = surface.ctx.createImageData(W, H);
  }
  const rgba = pixels!.data;
  const x0 = Math.sqrt(1 - amount),
    eps = Math.sqrt(amount);
  for (let i = 0; i < W * H; i++) {
    for (let k = 0; k < 3; k++) {
      const j = 3 * i + k;
      rgba[4 * i + k] = (x0 * field.source[j] + eps * field.noise[j] + 1) * 127.5;
    }
    rgba[4 * i + 3] = 255;
  }
  surface.ctx.putImageData(pixels!, 0, 0);
  return surface.image;
}
export function noise(d: Paint, art: View<'noise'>, p: number, override?: number) {
  const { ink, a, b } = d.theme;
  const amount = clamp(override ?? lerp(art.from, art.to, ramp(p, 0.03, 0.89)));
  d.halo(360, 559, 381, b, 0.22);
  d.clip(61, 335, 598, 430, 20, () => {
    d.ctx.imageSmoothingEnabled = true;
    d.ctx.drawImage(raster(amount), 61, 335, 598, 430);
  });
  d.box(61, 335, 598, 430, ink, 20, 0.27, 2);
  d.text(d.tr('Signal', '信号'), 65, 825, 25, ink);
  d.text(d.tr('Noise', '噪声'), 655, 825, 25, ink, 'right');
  d.text('1 − ᾱ  =  ' + amount.toFixed(2), 360, 826, 29, a, 'center', 700, 313);
  d.box(66, 852, 590, 12, ink, 6, 0.21);
  d.box(66, 852, 590 * amount, 12, d.gradient(66, 0, 656, 0, b, a), 6);
  d.dot(66 + 590 * amount, 858, 14, a);
}
