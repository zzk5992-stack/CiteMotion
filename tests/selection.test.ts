import { test } from 'node:test';
import assert from 'node:assert/strict';
import { library } from '../src/core/catalog.ts';
import { audit } from '../src/core/grounding.ts';
import { compatibleShots, selectWording } from '../src/core/selection.ts';
import { fieldExample } from '../src/core/field.ts';
import recorded from '../examples/field-results.json' with { type: 'json' };

test('the example replays actual saved text, including the first English language slip', () => {
  for (const lang of ['en', 'zh'] as const) {
    const { whole, separate } = fieldExample(lang);
    assert.equal(whole.scenes.length, 4);
    assert.ok(compatibleShots(whole, separate));
    for (const [i, s] of whole.scenes.entries()) {
      assert.equal(s.narration, recorded[lang].draft.scenes[i].narration);
      assert.equal(separate.scenes[i].title, recorded[lang].independent[i].words.title);
    }
    assert.ok(!audit(whole).some((f) => f.level === 'block'));
    assert.ok(!audit(separate).some((f) => f.level === 'block'));
    assert.ok(audit(separate).some((f) => f.code === (lang === 'zh' ? 'frequency' : 'mixed-language')));
  }
});

test('only compatible visuals and sources can exchange words, leaving all other fields intact', () => {
  const original = library[0].zh;
  const replacement = structuredClone(original);
  replacement.title = 'A separate title';
  replacement.palette = 'violet';
  replacement.scenes[1].title = '改写的标题';
  replacement.scenes[1].narration = '先看行人走过的路，再猜接下来怎么走。';
  replacement.scenes[1].seconds = 32;
  const copy = structuredClone(original);
  const next = selectWording(original, replacement, [1]);
  assert.deepEqual(original, copy);
  assert.equal(next.title, copy.title);
  assert.equal(next.palette, copy.palette);
  assert.equal(next.scenes[1].title, replacement.scenes[1].title);
  assert.notEqual(next.scenes[1].seconds, 32);
  assert.deepEqual(next.paper, copy.paper);
  assert.deepEqual(next.scenes[0], copy.scenes[0]);
  assert.deepEqual(next.scenes[1].art, copy.scenes[1].art);
  assert.throws(() => selectWording(original, replacement, [9]));
  assert.throws(() => selectWording(original, replacement, [0, 0]));
  for (const edit of [
    (s: typeof original) => (s.lang = 'en'),
    (s: typeof original) => (s.scenes[0].art = { kind: 'passage' } as const),
    (s: typeof original) => (s.paper.evidence[0].text += ' More.'),
    (s: typeof original) => s.paper.evidence[0].page++,
    (s: typeof original) => (s.paper.arxiv = '1234.11111'),
    (s: typeof original) => (s.paper.sha256 = 'a'.repeat(64)),
  ]) {
    const candidate = structuredClone(replacement);
    edit(candidate);
    assert.equal(compatibleShots(original, candidate), false);
    assert.throws(() => selectWording(original, candidate, [1]));
  }
});
