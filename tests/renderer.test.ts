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
import { animatedFocus, detailArea } from '../src/renderer/figure.ts';
import { needsPdf, pageImages, figurePages, sourceRect, pageKey, cropKey } from '../src/core/figures.ts';
import { paintFrame } from '../src/renderer/frame.ts';
import { hits } from '../src/renderer/models.ts';
import { candidate, routeRanking, routes } from '../src/renderer/routes.ts';
import { Paint } from '../src/renderer/paint.ts';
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
test('selected direction matches the rendered path, including both edges of the straight lane', () => {
  const { ctx } = newCanvas('portrait', 180);
  const d = new Paint(ctx, library[0].en);
  const lit: string[] = [];
  const names: string[] = [];
  d.label = (s, _x, _y, _size, _fg, bg) => {
    if (s.startsWith('#')) return;
    names.push(s);
    if (bg === d.theme.a) lit.push(s);
  };
  for (const count of [20, 2, 3, 4, 8, 17, 32]) {
    for (let selected = 0; selected < count; selected++) {
      lit.length = names.length = 0;
      routes(d, { kind: 'routes', count, reveal: false }, 0, 0, { selected });
      const [x, y] = candidate(selected, count)[3];
      const expected = y < 430 ? 'Ahead' : x < 360 ? 'Left' : 'Right';
      assert.deepEqual(lit, [expected], 'Path #' + (selected + 1) + ' of ' + count);
      if (count === 2) assert.deepEqual(names, ['Left', 'Right']);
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

test('a close-up returns to context and stays within the authorized crop for all page shapes', () => {
  const region = { x: 0.101, y: 0.201, w: 0.501, h: 0.501 };
  for (const [width, height] of [
    [5, 500],
    [600, 14],
    [2200, 1580],
    [400, 400],
  ]) {
    for (const x of [0, 0.3, 0.9, 1])
      for (const y of [0, 0.23, 1]) {
        const focus = { x, y, zoom: 4 };
        assert.equal(animatedFocus(focus, 0).zoom, 1);
        assert.equal(animatedFocus(focus, 1).zoom, 1);
        assert.equal(animatedFocus(focus, 0.6).zoom, 4);
        for (const p of [0.01, 0.2, 0.58, 0.96]) {
          const r = detailArea(width, height, animatedFocus(focus, p));
          assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= 1.000001 && r.y + r.h <= 1.000001);
          assert.ok(r.w >= 0.24999 && r.h >= 0.24999);
        }
      }
  }
  for (const change of [{ zoom: 5 }, { zoom: 0.95 }, { x: -0.1 }, { y: 1.1 }, { mode: 'invalid' }]) {
    assert.equal(
      artSchema.safeParse({ kind: 'figure', region, focus: { x: 0, y: 0.3, zoom: 2, ...change } })
        .success,
      false,
    );
  }
  const page = { image: make(600, 500), width: 600, height: 500 };
  assert.deepEqual(sourceRect(page, region), { x: 61, y: 101, w: 300, h: 250 });
  assert.deepEqual(sourceRect({ ...page, cropped: true }, region), { x: 0, y: 0, w: 600, h: 500 });
});
test('off-crop pixels do not affect the exported moving focus or still highlight', () => {
  const story = structuredClone(library[0].en);
  story.paper.sha256 = '0'.repeat(64);
  const first = story.scenes[0],
    page = story.paper.evidence.find((e) => e.id === first.evidence)!.page;
  const region = { x: 0.25, y: 0.25, w: 0.5, h: 0.5 };
  const source = make(160, 120),
    ctx = source.getContext('2d')!;
  const cropped = make(80, 60);
  for (const mode of ['zoom', 'highlight'] as const) {
    first.art = { kind: 'figure', region, focus: { x: 1, y: 0, zoom: 3, mode } };
    const full = new Map([
      [pageKey(story.paper.sha256, page), { image: source, width: 160, height: 120, make }],
    ]);
    const clip = new Map([
      [
        cropKey(story.paper.sha256, page, region),
        { image: cropped, width: 80, height: 60, cropped: true as const },
      ],
    ]);
    const render = (frames: import('../src/core/figures.ts').Frames) =>
      hash(poster(story, first.seconds * 0.55, 'portrait', 360, frames));
    const results = new Set<string>();
    for (const tone of ['#f00', '#0f0']) {
      ctx.fillStyle = tone;
      ctx.fillRect(0, 0, 160, 120);
      ctx.fillStyle = '#23445c';
      ctx.fillRect(40, 30, 80, 60);
      cropped.getContext('2d')!.drawImage(source, 40, 30, 80, 60, 0, 0, 80, 60);
      results.add(render(new Map([...full.entries()].map(([key, image]) => [key, { ...image }]))));
      results.add(render(clip));
    }
    assert.equal(results.size, 1);
  }
});
