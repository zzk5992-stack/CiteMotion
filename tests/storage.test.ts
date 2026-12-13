import { test } from 'node:test';
import assert from 'node:assert/strict';
import { library } from '../src/core/catalog.ts';
import { storeMedia, loadMedia } from '../src/web/storage.ts';
import type { Film } from '../src/web/pack.ts';

const film: Film = {
  story: library[0].en,
  clips: [['region', new Blob([new Uint8Array([0, 21, 255])], { type: 'image/png' })]],
  track: { blob: new File(['sound'], 'PRIVATE.wav', { type: 'audio/wav' }), ext: 'wav', ai: true },
};

test('device library round-trips typed bytes without original filenames or Blob records', async () => {
  const row = await storeMedia(film, new AbortController().signal);
  assert.deepEqual(Object.keys(row).sort(), ['clips', 'story', 'track']);
  assert.ok(!(row.track?.blob instanceof Blob));
  assert.ok(!(row.clips[0][1] instanceof Blob));
  assert.ok(!JSON.stringify(row).includes('PRIVATE'));
  const loaded = loadMedia(structuredClone(row));
  assert.deepEqual(loaded.story, film.story);
  assert.ok(loaded.track?.ai);
  assert.equal(loaded.track.ext, 'wav');
  assert.equal(loaded.track.blob.type, 'audio/wav');
  assert.equal(await loaded.track.blob.text(), 'sound');
  assert.equal(loaded.clips[0][0], 'region');
  assert.equal(loaded.clips[0][1].type, 'image/png');
  assert.deepEqual(await loaded.clips[0][1].arrayBuffer(), await film.clips[0][1].arrayBuffer());
});

test('earlier Blob films still load, damaged media and cancelled writes fail', async () => {
  const loaded = loadMedia(film);
  assert.equal(loaded.track?.blob, film.track?.blob);
  assert.equal(loaded.clips[0][1], film.clips[0][1]);
  assert.throws(() =>
    loadMedia({ ...film, clips: [['region', { type: 'image/png', bytes: {} as ArrayBuffer }]] }),
  );
  await assert.rejects(storeMedia(film, AbortSignal.abort()), { name: 'AbortError' });
});
