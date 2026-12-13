import { requireGrounded } from '../core/grounding.ts';
import { selectedOnly } from '../core/edit.ts';
import { parseStory, evidenceOf, type Story } from '../core/story.ts';
import { cropKey, figureImage, requirePages, type PageImage } from '../core/figures.ts';
import type { Workspace } from './session.ts';

export type Track = { blob: Blob; ext: string; ai: boolean };
export type Film = { story: Story; track?: Track; clips: [string, Blob][] };
export type Assets = { frames: Map<string, PageImage>; track?: Track };

function png(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Could not copy the selected figure.'))),
      'image/png',
    ),
  );
}
/** Only explicitly cited excerpts, exact crops and the current audio track cross this boundary. */
export async function pack(
  ws: Workspace,
  signal: AbortSignal,
  includeAudio = true,
  embedSample = false,
): Promise<Film> {
  const story = parseStory(selectedOnly(ws.story));
  requireGrounded(story);
  requirePages(story, ws.frames);
  const clips = new Map<string, Blob>();
  const current = ws.recording();
  let track: Track | undefined;
  if (includeAudio) {
    if (current) {
      const { blob, ext, ai } = current;
      // Strip the original filename and modification timestamp of imported File objects.
      track = { blob: blob.slice(0, blob.size, blob.type), ext, ai };
    } else if (embedSample && ws.audioURL()) {
      const r = await fetch(ws.audioURL()!, { signal });
      if (!r.ok) throw new Error('Audio ' + r.status);
      track = { blob: await r.blob(), ext: 'mp3', ai: true };
    }
  }
  for (const scene of story.scenes) {
    signal.throwIfAborted();
    if (scene.art.kind !== 'figure') continue;
    const page = figureImage(story, scene, ws.frames)!;
    const r = scene.art.region;
    const key = cropKey(story.paper.sha256, evidenceOf(story, scene).page, r);
    if (clips.has(key)) continue;
    const { image, width: w, height: h } = page;
    const x = page.cropped ? 0 : Math.ceil(r.x * w),
      y = page.cropped ? 0 : Math.ceil(r.y * h);
    const width = page.cropped ? w : Math.floor((r.x + r.w) * w) - x,
      height = page.cropped ? h : Math.floor((r.y + r.h) * h) - y;
    if (width < 1 || height < 1) throw new Error('The selected area is too small. / 选区太小。');
    const c = document.createElement('canvas');
    c.width = width;
    c.height = height;
    c.getContext('2d')!.drawImage(image, x, y, width, height, 0, 0, width, height);
    clips.set(key, await png(c));
  }
  signal.throwIfAborted();
  return { story, clips: [...clips.entries()], track };
}
export async function unpack(film: Film): Promise<Assets> {
  const frames = new Map<string, PageImage>();
  for (const [key, blob] of film.clips) {
    if (!(blob instanceof Blob) || blob.type !== 'image/png') throw new Error('Invalid figure');
    const image = new Image();
    const url = URL.createObjectURL(blob);
    try {
      image.src = url;
      await image.decode();
      frames.set(key, { image, width: image.naturalWidth, height: image.naturalHeight, cropped: true });
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  requirePages(film.story, frames);
  if (film.track && (!(film.track.blob instanceof Blob) || !/^([a-z0-9]){2,5}$/i.test(film.track.ext)))
    throw new Error('Invalid audio');
  return { frames, track: film.track };
}
