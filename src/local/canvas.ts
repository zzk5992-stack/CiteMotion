import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import { join } from 'node:path';
import { root } from './bridge.ts';
import { configureRaster } from '../renderer/noise.ts';
import type { Layout } from '../renderer/frame.ts';

let prepared = false;
function prepare() {
  if (prepared) return;
  prepared = true;
  GlobalFonts.registerFromPath(
    join(root, 'node_modules/@fontsource-variable/manrope/files/manrope-latin-wght-normal.woff2'),
    'Manrope',
  );
  GlobalFonts.registerFromPath(
    join(root, 'node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2'),
    'IBM Plex Mono',
  );
  if (process.env.CITEMOTION_CJK_FONT)
    GlobalFonts.registerFromPath(process.env.CITEMOTION_CJK_FONT, 'CiteMotion CJK');
  configureRaster((w, h) => {
    const c = createCanvas(w, h);
    return {
      image: c as unknown as CanvasImageSource,
      ctx: c.getContext('2d') as unknown as CanvasRenderingContext2D,
    };
  });
}
export function newCanvas(layout: Layout = 'portrait', short = 720) {
  prepare();
  const long = Math.round((short * 16) / 9);
  const c = layout === 'portrait' ? createCanvas(short, long) : createCanvas(long, short);
  return { canvas: c, ctx: c.getContext('2d') as unknown as CanvasRenderingContext2D };
}
