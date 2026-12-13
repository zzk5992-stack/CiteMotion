import { test } from 'node:test';
import assert from 'node:assert/strict';
import { audit, auditScene, patchCount } from '../src/core/grounding.ts';
import { artSchema, parseStory, type Art, type Scene, type Evidence } from '../src/core/story.ts';
import { at, caption, cues, toSrt } from '../src/core/time.ts';
const source: Evidence = {
  id: 1,
  page: 3,
  label: 'Table',
  kind: 'passage',
  text: 'On Run A, mean latency: Atlas 95 ms; Luna 72 ms.',
};
const chart: Art = {
  kind: 'compare',
  metric: 'mean latency',
  context: 'Run A',
  unit: 'ms',
  rows: [
    { label: 'Atlas', value: '95' },
    { label: 'Luna', value: '72' },
  ],
};
const shot: Scene = {
  evidence: 1,
  title: 'Timing',
  seconds: 7,
  narration: 'Luna takes 72 ms.',
  art: chart,
};
const find = (art: Art, text = source.text, narration = 'Timing') =>
  auditScene({ ...shot, art, narration }, { ...source, text }).map((x) => x.code);

test('comparison binds labels, units and scope to one passage', () => {
  assert.deepEqual(find(chart), []);
  const flip = {
    ...chart,
    rows: [
      { label: 'Luna', value: '95' },
      { label: 'Atlas', value: '72' },
    ],
  };
  assert.ok(find(flip).includes('compare-pair'));
  assert.ok(find({ ...chart, unit: 's' }).includes('compare-pair'));
  assert.ok(find({ ...chart, context: 'Run B' }).includes('compare-scope'));
  assert.ok(find({ ...chart }, source.text + ' Atlas was also tested.').includes('compare-labels'));
});
test('missing, swapped or changed conditions are detected', () => {
  const text = 'MSE decreases by 49.3% (at 168) and 61.1% (at 336).';
  const check = (n: string) => find({ kind: 'passage' }, text, n);
  assert.ok(check('误差降了49.3%和61.1%。').includes('condition'));
  assert.ok(check('MSE: 168 → 61.1%, 336 → 49.3%').includes('pair-order'));
  assert.ok(check('MSE: 167 → 49.3%').includes('number'));
  assert.deepEqual(check('预测长度为168和336时，均方误差分别下降49.3%和61.1%。'), []);
  assert.ok(check('MSE: 168 → 49.3').includes('number'));
});
test('unit and numerical boundaries do not match substrings', () => {
  const check = (s: string, val: string, unit = 'ms') => find({ kind: 'metric', value: val, unit }, s);
  assert.deepEqual(check('95 ms', '95'), []);
  for (const bad of ['195 ms', '95 ms2', '0.95 ms', '95 ms%', '−95 ms', '95 MB'])
    assert.ok(check(bad, '95').includes('metric'), bad);
  assert.deepEqual(check('3.2 seconds elapsed.', '3.2', 's'), []);
  assert.deepEqual(check('训练下降 42 %。', '42', '%'), []);
});
test('keep uncertainty, model qualifiers and benchmark boundaries visible', () => {
  const a: Art = { kind: 'passage' };
  assert.ok(find(a, 'Only trainable parameters are compared.', '参数显著下降。').includes('trainable'));
  assert.ok(find(a, 'We compare two models.', '这是目前最优模型。').includes('unbounded'));
  assert.ok(find(a, 'This may be feasible.', 'This is feasible.').includes('hedge'));
  assert.ok(find(a, 'The method is often 30% faster.', '速度提升30%。').includes('frequency'));
  assert.ok(find(a, 'Latency drops to 10 ms.', '耗时10秒。').includes('unit'));
});
test('motion constraints and no executable instructions', () => {
  assert.equal(patchCount(336, 16, 8, true), 42);
  assert.equal(patchCount(336, 16, 8, false), 41);
  const a: Art = { kind: 'windows', length: 336, size: 16, stride: 8, pad: true };
  assert.deepEqual(find(a, 'Patch 336 points with size 16, stride 8, padding.'), []);
  assert.ok(find(a, 'Patch 336 points with size 16, stride 8.').includes('windows'));
  const tl: Art = { kind: 'timeline', observed: '3.2', forecast: '4.8', unit: 's' };
  assert.deepEqual(find(tl, 'Observe 3.2 seconds. Predict the future 4.8 seconds.'), []);
  assert.ok(find(tl, 'Observe 4.8 s. Predict 3.2 s.').includes('timeline'));
  assert.ok(
    find({ kind: 'flow', steps: ['encode', 'tokenize'] }, 'tokenize and encode').includes('flow'),
  );
  for (const fake of [
    { kind: 'code', js: 'alert()' },
    { ...chart, js: 'x' },
    { ...a, stride: 0 },
    { kind: 'noise', from: -3, to: 2 },
  ]) {
    assert.equal(artSchema.safeParse(fake).success, false);
  }
});
test('captions and canvas use the same interval boundaries', () => {
  const copy = { ...shot, narration: 'Look at the first row. '.repeat(8).trim() };
  const s = parseStory({
    lang: 'en',
    version: 1,
    palette: 'blue',
    paper: { title: 'Test', evidence: [source] },
    shortName: 'X',
    title: 'Test',
    scenes: [copy, shot],
  });
  assert.equal(at(s, 7).index, 1);
  assert.equal(at(s, 14).p, 1);
  const rows = cues(copy);
  assert.equal(rows.map((x) => x.text).join(' '), copy.narration);
  assert.equal(caption(copy, 0.99), rows.at(-1)!.text);
  assert.ok(toSrt(s).includes('00:00:07,000 --> 00:00:14,000'));
});

test('surface unsupported token position and exaggerated factors', () => {
  const a = { kind: 'passage' } as const;
  assert.ok(
    find(a, 'Add a classification token to the sequence.', '在序列末尾加一个分类标记。').includes(
      'position',
    ),
  );
  assert.ok(find(a, 'The speedup is between 10 and 50 times.', '百倍加速').includes('written-ratio'));
  assert.ok(find(a, 'Other et al. propose a method.', 'Here is a method.').includes('attribution'));
});
test('top-k, relative gains, new datasets and efficiency claims need evidence', () => {
  const a = { kind: 'passage' } as const;
  const source = 'We observed 67.8% top-1 accuracy, a 4% relative improvement.';
  const flags = find(a, source, '在 ImageNet 上准确率达 67.8%，提升 4%。');
  for (const code of ['top-k', 'relative', 'added-dataset']) assert.ok(flags.includes(code));
  assert.deepEqual(find(a, source, 'Top-1 准确率为 67.8%，相对提升 4%。'), []);
  assert.ok(
    find(
      a,
      'The optimizer did well in this comparison.',
      '使用这种算法能有效提升模型训练效率。',
    ).includes('added-efficiency'),
  );
});

test('film titles cannot cite a number found only in an unused passage', () => {
  const s = parseStory({
    version: 1,
    lang: 'en',
    title: 'A score of 422',
    shortName: 'Score',
    palette: 'blue',
    paper: {
      title: 'Test report',
      evidence: [source, { ...source, id: 2, text: 'A different test takes 422 ms.' }],
    },
    scenes: [shot],
  });
  assert.deepEqual(
    audit(s).map((x) => x.code),
    ['title-number'],
  );
});

test('a stronger result at equal compute does not establish a cost saving', () => {
  const text = 'Run B reached a higher score with the same computational budget.';
  const check = (narration: string, excerpt = text) =>
    auditScene(
      { ...shot, title: 'Score', narration, art: { kind: 'passage' } },
      { ...source, text: excerpt },
    );
  for (const n of [
    '是否更好？它能以更低的成本训练。',
    'Is it better? It is cheaper.',
    '以更低的成本实现更好的表现。',
    'Run B is cheaper.',
    'It improves the score at lower computational cost.',
    '计算开销降低了。',
  ]) {
    assert.ok(
      check(n).some((v) => v.code === 'budget' && v.level === 'block'),
      n,
    );
  }
  assert.equal(check('相同计算预算下，后者的分数更高。').length, 0);
  assert.equal(check('同等预算下更好，并不代表成本更低。')[0].level, 'review');
  assert.equal(
    check('A smaller budget also worked.', text + ' It also worked with a smaller budget.').length,
    0,
  );
});
