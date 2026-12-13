import type { Film, Track } from './pack.ts';

// WebKit can reject Blobs in IndexedDB, particularly in temporary sessions.
// Keep bytes and MIME together. Existing direct Blob records remain readable.
type Binary = Blob | { bytes: ArrayBuffer; type: string };
export interface StoredFilm {
  story: Film['story'];
  track?: Omit<Track, 'blob'> & { blob: Binary };
  clips: [string, Binary][];
}
async function bytes(blob: Blob) {
  return { bytes: await blob.arrayBuffer(), type: blob.type };
}
function media(value: Binary) {
  if (value instanceof Blob) return value;
  if (!(value.bytes instanceof ArrayBuffer) || typeof value.type !== 'string')
    throw new Error('Invalid saved media.');
  return new Blob([value.bytes], { type: value.type });
}

export async function storeMedia(
  { story, track, clips }: Film,
  signal: AbortSignal,
): Promise<StoredFilm> {
  signal.throwIfAborted();
  const stored: StoredFilm = { story, clips: [] };
  for (const [key, image] of clips) {
    stored.clips.push([key, await bytes(image)]);
    signal.throwIfAborted();
  }
  if (track) {
    stored.track = { ext: track.ext, ai: track.ai, blob: await bytes(track.blob) };
    signal.throwIfAborted();
  }
  return stored;
}

export function loadMedia({ story, track, clips }: StoredFilm): Film {
  return {
    story,
    clips: clips.map(([key, image]) => [key, media(image)]),
    track: track ? { ext: track.ext, ai: track.ai, blob: media(track.blob) } : undefined,
  };
}
