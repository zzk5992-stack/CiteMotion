import type { Story, Scene, Region } from './story.ts';
import { evidenceOf } from './story.ts';
import { checkPdf, digest, pdfAssets, type PdfReader } from './extract.ts';

/** Runtime resources only. No file names, local URLs, page pixels or attachments enter JSON. */
export type PageImage =
  | { image: HTMLCanvasElement; width: number; height: number; make: PageFactory; cropped?: false }
  | { image: CanvasImageSource; width: number; height: number; cropped: true };
// Use the exact same integer pixels for video, the interactive viewer and
// exported illustrations. Rounding inward leaves out unrelated page edges.
export function sourceRect(page: Pick<PageImage, 'width' | 'height' | 'cropped'>, r: Region) {
  const { width: w, height: h } = page;
  if (page.cropped) return { x: 0, y: 0, w, h };
  const x = Math.ceil(r.x * w),
    y = Math.ceil(r.y * h);
  const width = Math.min(w, Math.floor((r.x + r.w) * w)) - x;
  const height = Math.min(h, Math.floor((r.y + r.h) * h)) - y;
  if (width < 1 || height < 1) throw new Error('The selected area is too small. / 选区太小。');
  return { x, y, w: width, h: height };
}
export type Frames = ReadonlyMap<string, PageImage>;
export type PageFactory = (w: number, h: number) => HTMLCanvasElement;
export function pageKey(hash: string | undefined, page: number) {
  return (hash ?? '') + '#' + page;
}
export function cropKey(hash: string | undefined, page: number, r: Region) {
  return pageKey(hash, page) + '@' + [r.x, r.y, r.w, r.h].join(',');
}
function backingImage(s: Story, v: Scene, frames?: Frames) {
  if (!frames || v.art.kind !== 'figure') return;
  const page = evidenceOf(s, v).page;
  return (
    frames.get(cropKey(s.paper.sha256, page, v.art.region)) ?? frames.get(pageKey(s.paper.sha256, page))
  );
}
// Canvas interpolation can sample colors just outside a drawImage source
// rectangle. Copy the chosen pixels once before any resampling. Rasterized
// pages are immutable. Cap the cache so repeated edits do not retain all crops.
const cache = new WeakMap<PageImage, Map<string, PageImage>>();
export function figureImage(s: Story, v: Scene, frames?: Frames): PageImage | undefined {
  if (v.art.kind !== 'figure') return;
  const page = backingImage(s, v, frames);
  if (!page || page.cropped) return page;
  const { x, y, w, h } = sourceRect(page, v.art.region);
  const key = [x, y, w, h].join(',');
  const items = cache.get(page) ?? new Map<string, PageImage>();
  const existing = items.get(key);
  if (existing) return existing;
  const image = page.make(w, h);
  const pixels = page.image.getContext('2d')!.getImageData(x, y, w, h);
  image.getContext('2d')!.putImageData(pixels, 0, 0);
  const clip = { image, width: w, height: h, cropped: true as const };
  if (items.size >= 2) items.delete(items.keys().next().value!);
  items.set(key, clip);
  cache.set(page, items);
  return clip;
}
export function figurePages(s: Story) {
  return Array.from(
    new Set(s.scenes.filter((v) => v.art.kind === 'figure').map((v) => evidenceOf(s, v).page)),
  );
}
export function needsPdf(s: Story, frames?: Frames) {
  return s.scenes.some((v) => v.art.kind === 'figure' && !backingImage(s, v, frames));
}
export function requirePages(s: Story, frames?: Frames) {
  if (needsPdf(s, frames))
    throw new Error(
      'Relink the original PDF to render a figure. / 请重新关联原始 PDF，再渲染框选画面。',
    );
}
export async function pageImages(
  pdf: PdfReader,
  bytes: Uint8Array,
  hash: string,
  numbers: number[],
  make: PageFactory,
  signal?: AbortSignal,
) {
  checkPdf(bytes);
  if ((await digest(bytes)) !== hash)
    throw new Error(
      'PDF checksum mismatch. Choose the original file and version. / PDF 指纹不符，请选择最初导入的版本。',
    );
  if (numbers.length > 8) throw new Error('Maximum 8 pages.');
  signal?.throwIfAborted();
  const task = pdf.getDocument({
    data: bytes.slice(),
    cMapUrl: pdfAssets('cmaps'),
    cMapPacked: true,
    standardFontDataUrl: pdfAssets('standard_fonts'),
    wasmUrl: pdfAssets('wasm'),
    verbosity: 0,
    disableFontFace: true,
    disableStream: true,
    disableAutoFetch: true,
    enableXfa: false,
    useWorkerFetch: false,
    maxImageSize: 20_000_000,
  });
  task.onPassword = () => {
    void task.destroy();
  };
  const images = new Map<string, PageImage>();
  try {
    const doc = await task.promise;
    for (const n of numbers) {
      signal?.throwIfAborted();
      const page = await doc.getPage(n);
      const output = await rasterPage(page, make, signal);
      images.set(pageKey(hash, n), output);
      page.cleanup();
    }
    return images;
  } finally {
    await task.destroy();
  }
}

export async function rasterPage(
  page: import('pdfjs-dist').PDFPageProxy,
  make: PageFactory,
  signal?: AbortSignal,
  resolution = 2100,
): Promise<PageImage> {
  const size = page.getViewport({ scale: 1 });
  const maxEdge = Math.max(size.width, size.height);
  if (!(Number.isFinite(maxEdge) && maxEdge > 0)) throw new Error('Invalid page size');
  const viewport = page.getViewport({ scale: resolution / maxEdge });
  const width = Math.max(1, Math.floor(viewport.width)),
    height = Math.max(1, Math.floor(viewport.height));
  const canvas = make(width, height);
  const render = page.render({ canvas, viewport, annotationMode: 0, background: '#ffffff' });
  const cancel = () => render.cancel();
  signal?.addEventListener('abort', cancel, { once: true });
  try {
    await render.promise;
  } finally {
    signal?.removeEventListener('abort', cancel);
  }
  signal?.throwIfAborted();
  return { image: canvas, width, height, make };
}
