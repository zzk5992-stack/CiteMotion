import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fromText, parseArxiv, checkPdf } from '../src/core/extract.ts';
import { visualOptions } from '../src/core/visuals.ts';
import { dataSentence } from '../src/core/recipes.ts';
import { parseStory } from '../src/core/story.ts';
import { audit } from '../src/core/grounding.ts';
import {
  screenReview,
  compilePlan,
  extractive,
  makePrompt,
  modelObject,
  passages,
  reviewPrompt,
  type RequestPlan,
} from '../src/core/planner.ts';

const text = [
  'Our method outperforms Amber and Oak on MSE with an average reduction of 12.3% (at 15), 23.1% (at 30) and 34.5% (at 45).',
  'Observe 3.2 seconds. Predict the next 4.8 seconds.',
  'On Run A, mean latency: Atlas 95 ms; Luna 72 ms.',
  'Encode → pool → decode.',
  'Do not send this private excerpt.',
];
const paper = fromText('QA', text.join('\n'));
const req: RequestPlan = { paper, lang: 'en', angle: 'results', picks: [2, 3, 4, 1] };
const json = {
  shortName: 'QA',
  title: 'Check the settings',
  scenes: req.picks!.map((id, i) => ({
    slot: i + 1,
    title: 'Evidence',
    narration: 'Read the evidence.',
    visual: 0,
    id,
  })),
};

test('plain text path needs no model, binds numeric scenes, and survives JSON round trip', () => {
  const draft = extractive(req);
  assert.deepEqual(
    draft.scenes.map((s) => s.art.kind),
    ['timeline', 'compare', 'flow', 'horizons'],
  );
  assert.deepEqual(
    audit(draft).filter((x) => x.level === 'block'),
    [],
  );
  assert.deepEqual(parseStory(JSON.parse(JSON.stringify(draft))), draft);
  assert.throws(() => parseStory({ ...draft, providerSecret: 'secret' }));
  assert.throws(() => parseStory({ ...draft, paper: { ...draft.paper, arxiv: 'http://host' } }));
});
test('no unselected excerpts in a generation or review prompt', () => {
  const shot = compilePlan(req, json);
  assert.deepEqual(
    shot.scenes.map((s) => s.evidence),
    [2, 3, 4, 1],
  );
  for (const prompt of [makePrompt(req), reviewPrompt(shot)]) {
    assert.ok(!JSON.stringify(prompt).includes('private excerpt'));
    assert.ok(prompt.user.includes('12.3%'));
  }
  assert.throws(() => passages({ ...req, picks: [1, 1] }));
  assert.throws(() => passages({ ...req, picks: [99] }));
  assert.throws(() => compilePlan(req, { ...json, scenes: json.scenes.toReversed() }));
  assert.deepEqual(
    compilePlan(req, { ...json, scenes: json.scenes.map((x) => ({ ...x, visual: 27, js: 'fake' })) }),
    shot,
  );
  const result = screenReview(shot, [
    { scene: 1, severity: 'issue', detail: 'The original says 9.7 seconds.' },
    { scene: 1, severity: 'check', detail: 'Check 3.2 seconds.' },
  ]);
  assert.equal(result.discarded, 1);
  assert.equal(result.notes.length, 1);
});
test('one object only, no snippets or tool code', () => {
  for (const raw of ['{}', '```json\n{}\n```', '<think>hidden</think>\n{}', '{}`'])
    assert.deepEqual(modelObject(raw), {});
  for (const raw of ['{} {}', 'alert(1)', '{x:1}', '```js\neval(1)\n```'])
    assert.throws(() => modelObject(raw));
});
test('motion choices require recognizable source structure', () => {
  const first = (s: string) => visualOptions(s)[0].kind;
  assert.equal(first('A patch length of 16, stride 8 for 336 points with padding.'), 'windows');
  assert.equal(first('先观察 3.2 秒，预测未来 4.8 秒。'), 'timeline');
  assert.equal(first('We generate 6 future trajectories for evaluation.'), 'routes');
  assert.equal(first('The forward process adds Gaussian noise.'), 'noise');
  assert.equal(first('First tokenize, then encode, finally decode.'), 'flow');
  assert.equal(first('50% versus 57%.'), 'metric');
  assert.equal(first('The technique has potential.'), 'passage');
  assert.equal(first('A trial → x ± y.'), 'passage');
});
test('data recipe binds every horizon and can be audited outside the UI', () => {
  for (const lang of ['zh', 'en'] as const) {
    const s = dataSentence(paper.evidence[0], lang)!;
    assert.equal(s.art.kind, 'horizons');
    for (const word of ['12.3%', '15', '23.1%', '30', '34.5%', '45', 'Amber'])
      assert.ok(s.narration.includes(word));
    for (const e of paper.evidence.slice(1, 4)) assert.ok(dataSentence(e, lang));
  }
});
test('ingress accepts a versioned modern arXiv identifier and no arbitrary URL', () => {
  assert.equal(parseArxiv('https://arxiv.org/pdf/1602.05629v4.pdf#page=2'), '1602.05629v4');
  for (const bad of [
    'http://arxiv.org.invalid/abs/1234.12345',
    '../../foo',
    'https://localhost',
    'https://arxiv.org/abs/2000.1234/../',
    '0000.1234v0',
  ])
    assert.equal(parseArxiv(bad), undefined);
  assert.throws(() => checkPdf(new TextEncoder().encode('not a pdf')));
});
test('additional structures are mined from the excerpt, never model-provided numbers', () => {
  const bank: Record<string, string> = {
    change: 'The miss rate falls from 27.8% to 9.3%.',
    ablation: 'We see an error rate of 4% with smoothing, compared to 8% without smoothing.',
    paired: 'Both Birch and Cedar improve, obtaining 4.3% and 6.9% respective accuracy improvement.',
    range: 'We often see an improvement (15% to 30%).',
    combine: 'We combine information from image, audio, and text.',
    freeze: 'Low-rank adaptation freezes the weights and adds a trainable component.',
    graph: 'We represent interactions as a graph.',
  };
  for (const [kind, text] of Object.entries(bank)) {
    const s = extractive({ paper: fromText('Synthetic', text), angle: 'method', lang: 'en' });
    assert.equal(s.scenes[0].art.kind, kind);
    assert.equal(audit(s).filter((x) => x.level === 'block').length, 0);
    s.paper.evidence[0].text = 'This is an unrelated passage.';
    assert.ok(audit(s).some((x) => x.code === 'pattern'));
  }
  assert.equal(visualOptions('We tested 1M iterations.')[0].kind, 'passage');
});
test('a percentage spelled out in Chinese is still checked', () => {
  const s = extractive({
    paper: fromText('Trial', 'The reported error is 3.57% on the test set.'),
    lang: 'zh',
    angle: 'overview',
  });
  s.scenes[0].narration = '测试集误差为百分之三点五七。';
  assert.equal(audit(s).length, 0);
  s.scenes[0].narration = '测试集误差为百分之三点六七。';
  assert.ok(audit(s).some((x) => x.code === 'number'));
});

test('named scenes bind to pinned passages independent of property order', () => {
  const line = { title: 'A question', narration: 'Read this claim.' };
  const reply = {
    title: 'Test',
    shortName: 'ABC',
    scene3: line,
    scene2: line,
    scene1: line,
    scene4: line,
  };
  assert.deepEqual(
    compilePlan(req, reply).scenes.map((s) => s.evidence),
    req.picks,
  );
  assert.throws(() => compilePlan(req, { ...reply, scene1: undefined }));
  assert.throws(() => compilePlan(req, { ...reply, scene5: line }));
  assert.throws(() => compilePlan(req, { ...reply, scene1: { ...line, slot: 2 } }));
  assert.match(makePrompt(req).system, /"scene4":/);
});

test('only recover missing scene separators on a new line and disclose it', () => {
  const usage = { ms: 1, provider: 'test', model: 'test', separatorsRestored: false };
  const s = '{"scene1":{"title":"x"}\n"scene2":{"title":"y"}}';
  assert.throws(() => modelObject(s));
  assert.deepEqual(modelObject(s, usage), { scene1: { title: 'x' }, scene2: { title: 'y' } });
  assert.equal(usage.separatorsRestored, true);
  assert.throws(() => modelObject(s.replace('"scene2"', '"narration"'), usage));
  assert.throws(() => modelObject(s.replace('"x"', '"x","junk"'), usage));
});

test('specialized visuals require the matching relation', () => {
  const art = (x: string) => visualOptions(x)[0].kind;
  assert.equal(art('We trade off between speed and accuracy.'), 'tradeoff');
  assert.equal(art('We introduce a method to predict motion.'), 'mechanism');
  assert.equal(
    art('The best model reaches accuracy of 88.55% on A, 90.72% on B and 77.63% on C.'),
    'scores',
  );
  assert.equal(art('We check paths on an obstacle map.'), 'obstacles');
  assert.equal(art('Our graph benchmarks include a protein-protein interaction dataset.'), 'passage');
});
