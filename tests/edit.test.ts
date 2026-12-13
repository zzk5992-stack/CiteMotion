import { test } from 'node:test';
import assert from 'node:assert/strict';
import { library, sampleTrack } from '../src/core/catalog.ts';
import { duration } from '../src/core/time.ts';
import { sourceForReview, align, comparable } from '../src/core/edit.ts';
import { reviewPrompt } from '../src/core/planner.ts';

test('a soundtrack is detached when its words or timing change', () => {
  for (const { en, zh } of library) {
    for (const story of [en, zh]) {
      const original = sampleTrack(story);
      assert.ok(original);
      const clone = structuredClone(story);
      clone.scenes[0].title = 'new title';
      assert.equal(sampleTrack(clone), original);
      clone.scenes[0].narration += ' Extra.';
      assert.equal(sampleTrack(clone), undefined);
      const longer = align(story, duration(story) + 1);
      assert.equal(sampleTrack(longer), undefined);
      assert.ok(Math.abs(duration(longer) - duration(story) - 1) < 1e-6);
      assert.throws(() => align(story, 0));
      assert.ok(comparable(story, clone));
      assert.equal(comparable(en, zh), false);
    }
  }
});
test('independent review can exclude private scenes and renumber the reply', () => {
  const { en } = library[0];
  const { story, original } = sourceForReview(en, [3, 1, 3]);
  assert.deepEqual(original, [1, 3]);
  assert.equal(story.paper.evidence.length, 2);
  const packed = reviewPrompt(story);
  assert.ok(!packed.user.includes(en.scenes[0].narration));
  assert.ok(!packed.user.includes(en.paper.evidence[2].text));
  assert.deepEqual(
    JSON.parse(packed.user).scenes.map((s: { scene: number }) => s.scene),
    [1, 2],
  );
  assert.throws(() => sourceForReview(en, [9]));
});
