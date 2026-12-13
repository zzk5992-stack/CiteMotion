import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as pdf from 'pdfjs-dist/legacy/build/pdf.mjs';
import { createCanvas } from '@napi-rs/canvas';
import { anchors, scanFigures, proposals, withFigures } from '../src/core/gallery.ts';
import { examplePdf } from '../src/core/example.ts';
import { digest, readPdf } from '../src/core/extract.ts';
import { needsPdf, pageImages, figurePages } from '../src/core/figures.ts';
import { compilePlan, makePrompt, reviewPrompt, extractive } from '../src/core/planner.ts';
import { paperSchema } from '../src/core/story.ts';
import { requireGrounded } from '../src/core/grounding.ts';
import { choices } from '../src/core/edit.ts';

const make = (w: number, h: number) => createCanvas(w, h) as unknown as HTMLCanvasElement;
test('a vector PDF can become a reviewed figure draft. Only caption text reaches either model', async () => {
  const source = examplePdf(),
    hash = await digest(source);
  const paper = await readPdf(pdf, source);
  const [v, ...other] = await scanFigures(pdf, source, hash, make);
  assert.deepEqual(
    other.map((o) => [o.label, o.page, o.table]),
    [
      ['Figure 2', 2, false],
      ['Table 1', 2, true],
    ],
  );
  for (const [v, top, h] of [
    [other[0], 195, 217],
    [other[1], 542, 115],
  ] as const) {
    assert.ok(Math.abs(v.figure.y - top / 792) < 0.015);
    assert.ok(Math.abs(v.figure.h - h / 792) < 0.015);
  }
  const ordered = extractive({
    ...withFigures(paper, [other[1], v, other[0]]),
    lang: 'en',
    angle: 'results',
  });
  assert.deepEqual(
    ordered.scenes.map((q) => q.title),
    ['Table 1', 'Figure 1', 'Figure 2'],
  );
  assert.deepEqual(figurePages(ordered), [2, 1]);
  requireGrounded(ordered);
  assert.equal(v.label, 'Figure 1');
  assert.equal(v.page, 1);
  assert.match(v.text, /synthetic crossing/);
  // The synthetic chart occupies x 46..566 and y 328..554 on a 612 by 792 point page.
  for (const [key, value] of Object.entries({ x: 46 / 612, y: 328 / 792, w: 520 / 612, h: 226 / 792 }))
    assert.ok(Math.abs(v.figure[key as keyof typeof v.figure] - value) < 0.015);
  const selected = withFigures(paper, [v]);
  assert.equal(selected.picks.length, 1);
  assert.ok(!paper.evidence.some((e) => e.figure));
  assert.ok(selected.paper.evidence.length > paper.evidence.length);
  const req = { ...selected, lang: 'en', angle: 'method' } as const;
  const draft = extractive(req);
  requireGrounded(draft);
  assert.equal(draft.scenes.length, 1);
  assert.deepEqual(draft.scenes[0].art, { kind: 'figure', region: v.figure });
  assert.ok(needsPdf(draft));
  assert.ok(!needsPdf(draft, await pageImages(pdf, source, hash, figurePages(draft), make)));
  const model = compilePlan(req, {
    shortName: 'Toy',
    title: 'A synthetic crossing',
    scene1: { title: 'Sample routes', narration: 'The example crossing is synthetic.' },
  });
  assert.deepEqual(model.scenes[0].art, draft.scenes[0].art);
  assert.ok(!paperSchema.safeParse({ ...model.paper, sha256: undefined }).success);
  for (const body of [makePrompt(req).user, reviewPrompt(model).user]) {
    assert.ok(body.includes('synthetic crossing'));
    for (const data of [
      hash,
      'Spruce',
      'Observ',
      'thumbnail',
      '"region"',
      '"x":',
      'base64',
      'data:image',
    ])
      assert.ok(!body.includes(data));
  }
  assert.deepEqual(choices(model.scenes[0], model).items[0], model.scenes[0].art);
  const trimmed = withFigures(paper, [v], false);
  assert.equal(trimmed.paper.evidence.length, 1);
  assert.deepEqual(trimmed.picks, [1]);
  await assert.rejects(scanFigures(pdf, source, '0'.repeat(64), make), /checksum/);
  const abort = new AbortController();
  abort.abort();
  await assert.rejects(scanFigures(pdf, source, hash, make, abort.signal), { name: 'AbortError' });
});

const line = (text: string, x = 85, right = 510, y = 324) => ({ text, x, right, y, h: 10 });
test('recognise numbered captions without turning common prose or another column into a plot', () => {
  const rect = [0, 0, 600, 800];
  assert.deepEqual(
    anchors([line('Figure 4 shows a typical result.'), line('Table 3 compares two outcomes.')], rect, 2),
    [],
  );
  const input = [
    line('Figure 1: Result A', 80, 288),
    line('Figure 2: Result B', 310, 520),
    line('图 3：示例中带有标签的曲线。', 76, 486, 210),
  ];
  const hints = anchors(input, rect, 3);
  assert.equal(hints.length, 3);
  assert.ok(hints[0].right <= hints[1].left);
  assert.ok(hints[0].right > 0.45 && hints[0].right < 0.55);
  const c = createCanvas(600, 800),
    ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, 600, 800);
  assert.deepEqual(proposals(hints, ctx.getImageData(0, 0, 600, 800)), []);
  ctx.fillStyle = '#256246';
  ctx.fillRect(82, 360, 196, 86);
  ctx.fillRect(328, 360, 191, 86);
  const images = proposals(hints, ctx.getImageData(0, 0, 600, 800));
  assert.equal(images.length, 2);
  assert.ok(images[0].figure.x + images[0].figure.w < images[1].figure.x);
  assert.ok(images.every((q) => q.page === 3));
});

test('a single raster block is never assigned to both a table and a figure', () => {
  const hints = anchors(
    [line('Table 1: A table above a figure', 85, 490, 536), line('Figure 1: A diagram below the table')],
    [0, 0, 600, 800],
    1,
  );
  const c = createCanvas(600, 800),
    ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, 600, 800);
  ctx.fillStyle = '#112233';
  ctx.fillRect(80, 288, 437, 134);
  assert.equal(proposals(hints, ctx.getImageData(0, 0, 600, 800)).length, 0);
  ctx.fillStyle = '#fff';
  ctx.fillRect(65, 349, 485, 20);
  const split = proposals(hints, ctx.getImageData(0, 0, 600, 800));
  assert.equal(split.length, 2);
  assert.ok(split[0].figure.y + split[0].figure.h <= split[1].figure.y);
});

test('keep the top and bottom rules around row groups even when an internal heading reads like prose', () => {
  const c = createCanvas(600, 800),
    ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, 600, 800);
  ctx.fillStyle = '#212723';
  for (const y of [63, 81, 136, 170, 249]) ctx.fillRect(77, y, 445, 1);
  const bounds = [0, 0, 600, 800];
  const hints = anchors(
    [
      line('Candidate results for groups of models', 118, 475, 731),
      line('Separate models under different budgets', 85, 498, 687),
      line('Another evaluation in the same setting', 85, 498, 623),
      line('Table 5. Comparison of model variants.', 85, 498, 525),
    ],
    bounds,
    8,
  );
  const [item] = proposals(hints, ctx.getImageData(0, 0, 600, 800));
  assert.ok(item.table);
  assert.ok(item.figure.y * 800 < 64);
  assert.ok((item.figure.y + item.figure.h) * 800 >= 249);
});
test('a table starting on the caption baseline keeps its heading out of the model prompt', () => {
  const c = createCanvas(600, 800),
    ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, 600, 800);
  ctx.fillStyle = '#182029';
  for (const y of [203, 223, 243, 263, 298]) ctx.fillRect(86, y, 414, 1);
  const hints = anchors(
    [line('Table 3: Dataset sizes for the study', 85, 498, 600), line('Dataset and size', 85, 218, 588)],
    [0, 0, 600, 800],
    7,
  );
  const [item] = proposals(hints, ctx.getImageData(0, 0, 600, 800));
  assert.equal(item.label, 'Table 3');
  assert.equal(item.text, 'Table 3: Dataset sizes for the study');
  assert.ok(Math.abs(item.figure.y * 800 - 203) < 1);
});
test('a running title and text in an asymmetric neighboring column stay outside a diagram', () => {
  const c = createCanvas(600, 800),
    ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, 600, 800);
  ctx.fillStyle = '#273a50';
  ctx.fillRect(149, 46, 311, 9);
  ctx.fillRect(110, 86, 200, 120);
  ctx.fillRect(332, 85, 164, 109);
  const hints = anchors(
    [
      line('A Thorough Evaluation of Illustrative Cases', 149, 460, 745),
      line('Ordinary prose sits beside the chart.', 110, 310, 696),
      line('Figure 3: Effect of a choice.', 321, 505, 580),
    ],
    [0, 0, 600, 800],
    3,
  );
  const [item] = proposals(hints, ctx.getImageData(0, 0, 600, 800));
  assert.ok(item.figure.x > 310 / 600);
  assert.ok(item.figure.y > 62 / 800);
});

test('the top of a tall architecture diagram survives a full column crop', () => {
  const c = createCanvas(600, 800),
    ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, 600, 800);
  ctx.fillStyle = '#112233';
  ctx.fillRect(62, 80, 210, 550);
  const hints = anchors([line('Figure 3. Architectural examples.', 55, 275, 146)], [0, 0, 600, 800], 4);
  const [candidate] = proposals(hints, ctx.getImageData(0, 0, 600, 800));
  assert.ok(candidate.figure.y * 800 <= 80);
  assert.ok((candidate.figure.y + candidate.figure.h) * 800 >= 630);
});
test('adjacent captions falling below consecutive tables get separate rows and headings', () => {
  const c = createCanvas(600, 800),
    ctx = c.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, 600, 800);
  ctx.fillStyle = '#182029';
  for (const y of [205, 222, 246, 269, 294, 309, 336]) ctx.fillRect(320, y, 199, 1);
  const hints = anchors(
    [
      line('Table 7. Results on the first dataset.', 306, 533, 514),
      line('Table 8. Results on the second dataset.', 306, 533, 450),
    ],
    [0, 0, 600, 800],
    8,
  );
  const bank = proposals(hints, ctx.getImageData(0, 0, 600, 800));
  assert.deepEqual(
    bank.map((v) => v.label),
    ['Table 7', 'Table 8'],
  );
  assert.ok(bank[0].figure.y + bank[0].figure.h < bank[1].figure.y);
  assert.ok(bank[0].figure.y * 800 < 206 && (bank[1].figure.y + bank[1].figure.h) * 800 > 335);
});
