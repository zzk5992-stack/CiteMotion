import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import * as pdf from 'pdfjs-dist/legacy/build/pdf.mjs';
import { createCanvas } from '@napi-rs/canvas';
import { library, sampleTrack } from '../src/core/catalog.ts';
import { examplePdf } from '../src/core/example.ts';
import { readPdf } from '../src/core/extract.ts';
import { type Story, parseStory, artSchema } from '../src/core/story.ts';
import { extractive } from '../src/core/planner.ts';
import { requireGrounded, patchCount } from '../src/core/grounding.ts';
import { poster } from '../src/local/encode.ts';
import { newCanvas } from '../src/local/canvas.ts';
import { at, duration, sceneStart, cues } from '../src/core/time.ts';
import { needsPdf, pageImages, figurePages } from '../src/core/figures.ts';
import { paintFrame } from '../src/renderer/frame.ts';
import { hits } from '../src/renderer/models.ts';
import { routeRanking } from '../src/renderer/routes.ts';
import { mixPixel } from '../src/renderer/noise.ts';
const make = (w: number, h: number) => createCanvas(w, h) as unknown as HTMLCanvasElement;
const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

test('all twelve curated films have evidence, narration and distinct frames at each cut', () => {
  for (const row of library) {
    for (const story of [row.en, row.zh]) {
      assert.doesNotThrow(() => requireGrounded(story));
      assert.ok(existsSync('public/' + sampleTrack(story)));
      assert.ok(duration(story) > 15 && duration(story) < 60);
      for (const layout of ['portrait', 'landscape'] as const) {
        const { canvas, ctx } = newCanvas(layout, 180);
        const hashes = new Set<string>();
        for (const [i, scene] of story.scenes.entries()) {
          const start = sceneStart(story, i);
          assert.equal(at(story, start).index, i);
          for (const q of [0.16, 0.88]) {
            paintFrame(ctx, story, start + scene.seconds * q, { layout });
            hashes.add(hash(canvas.data()));
          }
        }
        assert.ok(hashes.size >= story.scenes.length + 1);
        assert.equal(ctx.globalAlpha, 1);
      }
    }
  }
});
test('interactive teaching examples have deterministic, testable outcomes', () => {
  assert.equal(routeRanking(20)[0], 16);
  assert.equal(new Set(routeRanking(20)).size, 20);
  assert.equal(patchCount(336, 16, 8, false), 41);
  assert.equal(patchCount(336, 16, 8, true), 42);
  assert.equal(mixPixel(0.3, -0.6, 0), 0.3);
  assert.equal(mixPixel(0.3, -0.6, 1), -0.6);
  assert.equal(hits(1), -1);
  assert.ok(hits(0) > 0);
  const { canvas, ctx } = newCanvas('portrait', 180);
  const story = library[0].en;
  paintFrame(ctx, story, 2);
  const normal = hash(canvas.data());
  paintFrame(ctx, story, 2, { interactive: { route: { selected: 4, reveal: true } } });
  assert.notEqual(hash(canvas.data()), normal);
  paintFrame(ctx, story, 2);
  assert.equal(hash(canvas.data()), normal);
});

test('read, frame, relink and render a real PDF without serializing page pixels', async () => {
  const bytes = examplePdf();
  const paper = await readPdf(pdf, bytes);
  assert.equal(paper.title, 'Predicting a turn on a toy street');
  const story = extractive({ paper, angle: 'overview', lang: 'en' });
  assert.deepEqual(
    story.scenes.map((s) => s.art.kind),
    ['passage', 'timeline', 'compare', 'passage'],
  );
  const art = { kind: 'figure', region: { x: 0.074, y: 0.414, w: 0.854, h: 0.285 } } as const;
  story.scenes[0].art = art;
  const roundtrip: Story = parseStory(JSON.parse(JSON.stringify(story)));
  assert.ok(needsPdf(roundtrip));
  assert.throws(() => poster(roundtrip, 2), /PDF/);
  assert.equal(
    artSchema.safeParse({ ...art, region: { x: 0.7, y: 0.7, w: 0.4, h: 0.3 } }).success,
    false,
  );
  assert.doesNotMatch(JSON.stringify(roundtrip), /data:image|blob:|%PDF-/);
  const pages = figurePages(story);
  assert.deepEqual(pages, [1]);
  await assert.rejects(pageImages(pdf, bytes, 'a'.repeat(64), pages, make), /checksum/);
  const frames = await pageImages(pdf, bytes, paper.sha256!, pages, make);
  assert.equal(needsPdf(story, frames), false);
  const out = poster(story, 4, 'portrait', 360, frames);
  assert.equal(out.toString('ascii', 1, 4), 'PNG');
  assert.ok(out.length > 2000);
});

test('a mixed-language caption keeps the sign and decimal value in one cue', () => {
  const line = '这'.repeat(29) + '−65.1% 的变化需要对照原始数据和条件。';
  const rows = cues({ ...library[0].zh.scenes[0], narration: line });
  assert.ok(rows.some((r) => r.text.includes('−65.1%')));
  assert.equal(rows.map((r) => r.text).join(''), line);
  const more = cues({ ...library[0].zh.scenes[0], narration: '很'.repeat(31) + '🌕第二句继续' });
  assert.ok(more.some((r) => r.text.includes('🌕')));
});
