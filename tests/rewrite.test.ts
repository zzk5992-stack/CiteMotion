import { test } from 'node:test';
import assert from 'node:assert/strict';
import { audioSignature, library } from '../src/core/catalog.ts';
import { parseStory } from '../src/core/story.ts';
import { estimateSeconds } from '../src/core/time.ts';
import {
  proposeChange,
  rewriteInput,
  rewritePrompt,
  rewriteSchema,
  wordingSchema,
} from '../src/core/rewrite.ts';
import { rewrite } from '../src/local/providers.ts';

const story = parseStory({
  ...library[0].en,
  title: 'PRIVATE TITLE',
  paper: {
    title: 'PRIVATE PAPER',
    sha256: 'a'.repeat(64),
    evidence: [
      {
        id: 2,
        page: 4,
        kind: 'passage',
        label: 'PRIVATE LABEL',
        text: 'Alpha takes 32 ms per step on the toy benchmark.',
      },
      {
        id: 4,
        page: 5,
        kind: 'note',
        label: 'PRIVATE LABEL',
        text: 'Do not disclose this PRIVATE passage.',
      },
    ],
  },
  scenes: [
    {
      evidence: 4,
      title: 'PRIVATE SCENE',
      narration: 'A PRIVATE unused claim.',
      seconds: 4,
      art: { kind: 'passage' },
    },
    {
      evidence: 2,
      title: 'Early guess',
      narration: 'Too fast to be true.',
      seconds: 13,
      art: {
        kind: 'figure',
        region: { x: 0.12, y: 0.22, w: 0.6, h: 0.5 },
        focus: { x: 0.34, y: 0.1, mode: 'highlight', zoom: 2 },
      },
    },
  ],
});
const wording = {
  title: 'A timed step',
  narration: 'On the toy benchmark, Alpha takes 32 ms per step.',
};

test('redraft from evidence omits the previous words, labels, title, other excerpts and figure geometry', () => {
  const data = rewriteInput(story, 1, 'evidence');
  const prompt = rewritePrompt(data);
  assert.match(prompt.user, /32 ms/);
  assert.doesNotMatch(JSON.stringify([data, prompt]), /PRIVATE|0\.12|zoom|Early guess|Too fast|aaaaaa/);
  assert.equal(rewriteSchema.safeParse({ ...data, current: wording }).success, false);
  for (const mode of ['explain', 'shorten'] as const) {
    const p = rewritePrompt(rewriteInput(story, 1, mode));
    assert.match(p.user, /Early guess/);
    assert.match(p.user, /Too fast/);
    assert.doesNotMatch(p.user, /PRIVATE|zoom|aaaaaa/);
  }
  for (const invalid of [-1, 2, 1.5, NaN]) assert.throws(() => rewriteInput(story, invalid, 'evidence'));
});
test('a proposal changes only one title, narration and optional timing, keeping its crop and evidence', () => {
  const snapshot = structuredClone(story);
  const { next, findings } = proposeChange(story, 1, wording);
  assert.deepEqual(findings, []);
  assert.deepEqual(story, snapshot);
  const expected = structuredClone(story);
  Object.assign(expected.scenes[1], wording, { seconds: estimateSeconds(wording.narration) });
  assert.deepEqual(next, expected);
  assert.notEqual(audioSignature(next), audioSignature(story));
  assert.equal(proposeChange(story, 1, wording, true).next.scenes[1].seconds, 13);
  const unchanged = proposeChange(story, 1, {
    title: 'Just a heading',
    narration: story.scenes[1].narration,
  });
  assert.equal(audioSignature(unchanged.next), audioSignature(story));
  assert.ok(
    proposeChange(story, 1, { ...wording, title: 'Now 92 ms' }).findings.some(
      (f) => f.level === 'block',
    ),
  );
  assert.throws(() => proposeChange(story, 2, wording));
  for (const invalid of [
    { ...wording, art: { kind: 'passage' } },
    { ...wording, evidence: 4 },
    { ...wording, title: '' },
    { ...wording, narration: 'X'.repeat(321) },
  ])
    assert.equal(wordingSchema.safeParse(invalid).success, false);
});
test('a one-scene request uses the existing transport once and never accepts extra model fields', async () => {
  const request = rewriteInput(story, 1, 'evidence');
  const model = { provider: 'compatible', base: 'http://127.0.0.1:12732/v1', model: 'fixture' } as const;
  for (const valid of [true, false]) {
    let calls = 0;
    const job = rewrite(model, request, {
      send: async (req) => {
        calls++;
        assert.equal(req.url.pathname, '/v1/chat/completions');
        assert.doesNotMatch(req.body!, /PRIVATE|Too fast|Early guess|aaaaaa/);
        const payload = JSON.parse(req.body!);
        assert.equal(payload.messages[1].content, rewritePrompt(request).user);
        const content = JSON.stringify(valid ? wording : { ...wording, seconds: 7 });
        return {
          status: 200,
          body: Buffer.from(JSON.stringify({ choices: [{ message: { content } }] })),
        };
      },
    });
    if (valid) assert.deepEqual((await job).words, wording);
    else await assert.rejects(job, /Invalid scene/);
    assert.equal(calls, 1);
  }
});

test('English instructions do not introduce Chinese comparison words into an English edit', () => {
  for (const excerpt of [
    'The score matches the performance of Birch.',
    'It performs well compared to Ash.',
  ]) {
    const req = { lang: 'en', mode: 'evidence', excerpt, illustration: 'Original figure' } as const;
    assert.doesNotMatch(rewritePrompt(req).system, /[\u3400-\u9fff]/);
  }
});
