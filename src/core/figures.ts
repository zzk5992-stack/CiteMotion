import type { Story, Scene, Region } from './story.ts';
import { evidenceOf } from './story.ts';
import { checkPdf, digest, pdfAssets, type PdfReader } from './extract.ts';

/** Runtime resources only. No file names, local URLs, page pixels or attachments enter JSON. */
export type PageImage = { image: CanvasImageSource; width: number; height: number; cropped?: true };
export type Frames = ReadonlyMap<string, PageImage>;
export type PageFactory = (w: number, h: number) => HTMLCanvasElement;
export function pageKey(hash: string | undefined, page: number) {
  return (hash ?? '') + '#' + page;
}
export function cropKey(hash: string | undefined, page: number, r: Region) {
  return pageKey(hash, page) + '@' + [r.x, r.y, r.w, r.h].join(',');
}
export function figureImage(s: Story, v: Scene, frames?: Frames) {
  if (!frames || v.art.kind !== 'figure') return;
  const page = evidenceOf(s, v).page;
  return (
    frames.get(pageKey(s.paper.sha256, page)) ?? frames.get(cropKey(s.paper.sha256, page, v.art.region))
  );
}
export function figurePages(s: Story) {
  return Array.from(
    new Set(s.scenes.filter((v) => v.art.kind === 'figure').map((v) => evidenceOf(s, v).page)),
  );
}
export function needsPdf(s: Story, frames?: Frames) {
  return s.scenes.some((v) => v.art.kind === 'figure' && !figureImage(s, v, frames));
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
  return { image: canvas, width, height };
}
