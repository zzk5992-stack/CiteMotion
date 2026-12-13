import { library } from '../core/catalog.ts';
import { parseStory } from '../core/story.ts';
import { requireGrounded } from '../core/grounding.ts';
import { tr, toast } from './ui.ts';
import { local } from './api.ts';
import { unpack, type Assets, type Film } from './pack.ts';
import { loadMedia, storeMedia, type StoredFilm } from './storage.ts';
type RecordRow = StoredFilm & { id: string; created: number };
export type Reel = (typeof library)[number] & { mine?: Assets & { kept: boolean; url?: string } };
export const rotation: Reel[] = [...library];

function store<T>(op: (table: IDBObjectStore) => IDBRequest<T>, change = false, signal?: AbortSignal) {
  return new Promise<T>((resolve, reject) => {
    const req = indexedDB.open('citemotion-library', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('films', { keyPath: 'id' });
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      if (signal?.aborted) {
        db.close();
        reject(signal.reason);
        return;
      }
      try {
        const tx = db.transaction('films', change ? 'readwrite' : 'readonly');
        const abort = () => tx.abort();
        signal?.addEventListener('abort', abort, { once: true });
        const clear = () => signal?.removeEventListener('abort', abort);
        const result = op(tx.objectStore('films'));
        tx.oncomplete = () => {
          clear();
          resolve(result.result);
        };
        tx.onabort = () => {
          clear();
          reject(tx.error ?? signal?.reason);
        };
      } catch (e) {
        reject(e);
      } finally {
        db.close();
      }
    };
  });
}
async function prepare(row: RecordRow, kept: boolean): Promise<Reel> {
  if (!/^local-[a-f0-9-]{36}$/.test(row.id)) throw new Error('Invalid film identifier');
  const story = parseStory(row.story);
  requireGrounded(story);
  const assets = await unpack(loadMedia({ ...row, story }));
  return { id: row.id, zh: story, en: story, mine: { ...assets, kept } };
}
function prepend(reel: Reel) {
  const a = reel.mine!;
  if (a.track) a.url = URL.createObjectURL(a.track.blob);
  rotation.unshift(reel);
}
export async function loadShelf() {
  // A public Pages origin may be shared with the owner's other sites. Do not
  // put manuscripts in that origin's persistent storage.
  if (!local || !('indexedDB' in window)) return;
  try {
    const rows: RecordRow[] = await store((t) => t.getAll());
    let skipped = 0;
    for (const row of rows.sort((a, b) => a.created - b.created)) {
      try {
        prepend(await prepare(row, true));
      } catch {
        skipped++;
      }
    }
    if (skipped)
      toast(
        tr('Some saved films are incompatible with this version.', '部分已存短片与当前版本不兼容。'),
        true,
      );
  } catch {
    toast(
      tr(
        'Device storage is unavailable. You can still use this tab.',
        '无法读取本机片库，仍可在本标签页使用。',
      ),
    );
  }
}
export async function saveFilm(film: Film, keep: boolean, signal: AbortSignal) {
  const kept = !!local && keep;
  const row = { id: 'local-' + crypto.randomUUID(), created: Date.now(), ...film };
  const reel = await prepare(row, kept);
  signal.throwIfAborted();
  if (kept) {
    const stored = await storeMedia(film, signal);
    await store((t) => t.add({ id: row.id, created: row.created, ...stored }), true, signal);
  }
  prepend(reel);
  return row.id;
}
export async function removeFilm(id: string) {
  const reel = rotation.find((row) => row.id === id);
  if (!reel?.mine) return;
  if (reel.mine.kept) await store((t) => t.delete(id), true);
  if (reel.mine.url) URL.revokeObjectURL(reel.mine.url);
  const index = rotation.indexOf(reel);
  if (index !== -1) rotation.splice(index, 1);
}
