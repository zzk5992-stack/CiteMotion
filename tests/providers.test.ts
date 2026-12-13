import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generate, testConnection, review } from '../src/local/providers.ts';
import { checkedBase, routable, type Transport } from '../src/local/transport.ts';
import { fromText } from '../src/core/extract.ts';
import { extractive, type RequestPlan } from '../src/core/planner.ts';
import { providers, providerIds, type Connection } from '../src/core/providers.ts';

const paper = fromText(
  'Local test',
  'An optional example showing a latency of 25 ms.\nPrivate section not selected by the author.',
);
const input: RequestPlan = { paper, angle: 'overview', lang: 'en', picks: [1] };
const answer = JSON.stringify({
  shortName: 'Demo',
  title: 'Latency',
  scenes: [
    {
      slot: 1,
      title: 'What is the latency?',
      narration: 'Here the latency was 25 ms.',
      visual: 'do not use',
    },
  ],
});
const body = (x: unknown) => ({ status: 200, body: Buffer.from(JSON.stringify(x)) });
for (const id of providerIds.filter((x) => x !== 'mlx')) {
  test('contract: ' + id, async () => {
    const provider = providers[id];
    const settings: Connection = {
      provider: id,
      model: 'owner/test-model',
      key: 'fake-only-for-tests',
      base: id === 'compatible' ? 'https://example.org/gateway/v1' : undefined,
    };
    let calls = 0;
    const send: Transport = async (call) => {
      calls++;
      const req = JSON.parse(call.body!);
      assert.equal(req.model, settings.model);
      assert.ok(!call.url.href.includes('fake'));
      assert.ok(!call.body!.includes('fake'));
      assert.ok(!call.body!.includes('Private section'));
      assert.ok(call.body!.includes('25 ms'));
      assert.equal(call.method, 'POST');
      if (id === 'anthropic') {
        assert.equal(call.url.href, 'https://api.anthropic.com/v1/messages');
        assert.equal(call.headers['anthropic-version'], '2023-06-01');
        assert.equal(call.headers['x-api-key'], settings.key);
        assert.ok(!call.headers.Authorization);
        assert.ok(req.system && req.messages.length === 1);
        return body({
          content: [
            { type: 'thinking', thinking: 'omit' },
            { type: 'text', text: answer },
          ],
          usage: { input_tokens: 19, output_tokens: 11 },
        });
      }
      assert.equal(call.headers.Authorization, 'Bearer ' + settings.key);
      if (id === 'openai') {
        assert.equal(req.store, false);
        assert.equal(call.url.href, 'https://api.openai.com/v1/responses');
        assert.equal(typeof req.instructions, 'string');
        return body({
          output: [
            { type: 'reasoning' },
            { type: 'message', content: [{ type: 'output_text', text: answer }] },
          ],
          usage: { input_tokens: 19, output_tokens: 11 },
        });
      }
      assert.equal(call.url.href, (settings.base || provider.base) + '/chat/completions');
      assert.equal(req.stream, false);
      assert.equal(req.messages.length, 2);
      return body({
        choices: [{ message: { content: answer } }],
        usage: { prompt_tokens: 19, completion_tokens: 11 },
      });
    };
    const result = await generate(settings, input, { send });
    assert.equal(calls, 1);
    assert.equal(result.story.scenes[0].art.kind, 'metric');
    assert.equal(result.usage.inputTokens, 19);
    assert.equal(result.usage.outputTokens, 11);
    assert.ok(!JSON.stringify(result).includes(settings.key!));
  });
}
test('custom URLs never inherit a different endpoint secret', async () => {
  const prior = process.env.CITEMOTION_BASE_URL,
    key = process.env.CITEMOTION_API_KEY;
  process.env.CITEMOTION_BASE_URL = 'https://one.example.org/v1';
  process.env.CITEMOTION_API_KEY = 'never-forward-to-another-endpoint';
  try {
    const send: Transport = async (call) => {
      assert.equal(
        call.headers.Authorization,
        call.url.hostname === 'one.example.org' ? 'Bearer ' + process.env.CITEMOTION_API_KEY : undefined,
      );
      return body({ choices: [{ message: { content: '{"ok":true}' } }] });
    };
    for (const base of ['https://one.example.org/v1', 'https://other.example.org/v1']) {
      await testConnection({ provider: 'compatible', base, model: 'test' }, { send });
    }
  } finally {
    if (prior === undefined) delete process.env.CITEMOTION_BASE_URL;
    else process.env.CITEMOTION_BASE_URL = prior;
    if (key === undefined) delete process.env.CITEMOTION_API_KEY;
    else process.env.CITEMOTION_API_KEY = key;
  }
});
test('bad responses, rate limits and redirects do not trigger a retry or echo diagnostics', async () => {
  const config: Connection = { provider: 'openai', model: 'test', key: 'FAKE-only-test-token' };
  for (const status of [200, 302, 401, 429, 500]) {
    let count = 0;
    await assert.rejects(
      testConnection(config, {
        send: async () => {
          count++;
          return { status, body: Buffer.from(config.key!) };
        },
      }),
      (e) => e instanceof Error && !e.message.includes(config.key!),
    );
    assert.equal(count, 1);
  }
});
test('reviewer cannot silently introduce numbers or overwrite a scene', async () => {
  const story = extractive(input);
  const old = JSON.stringify(story);
  const result = await review({ provider: 'ollama', model: 'test' }, story, {
    send: async (req) => {
      assert.ok(!req.body!.includes('Private section'));
      return body({
        choices: [
          {
            message: {
              content: JSON.stringify({
                notes: [{ scene: 1, detail: 'Change this to 27 ms.', severity: 'issue' }],
              }),
            },
          },
        ],
      });
    },
  });
  assert.equal(result.notes.length, 0);
  assert.equal(result.discarded, 1);
  assert.equal(JSON.stringify(story), old);
});
test('restrict endpoint credentials, protocol, local ports and DNS address classes', () => {
  for (const url of ['https://example.com/v1', 'http://127.0.0.1:1234/v1', 'http://localhost:11434/v1'])
    assert.equal(checkedBase(url).href, url);
  for (const url of [
    'http://example.org/v1',
    'https://10.0.0.1/v1',
    'http://127.0.0.1:80/v1',
    'http://localhost:8080/admin',
    'https://example.com/v1?key=x',
    'https://name:pass@example.org/v1',
    'https://example.org/v1/chat/completions',
    'file:///etc/hosts',
    'https://example.org/../abc',
    'https://127.1/v1',
  ])
    assert.throws(() => checkedBase(url), url);
  for (const ip of [
    '::1',
    '::ffff:127.0.0.1',
    '169.254.169.254',
    '192.168.1.2',
    '100.64.1.1',
    'fe80::1',
    '10.1.2.3',
    '::',
    '0.0.0.0',
    '127.0.0.1',
  ])
    assert.equal(routable(ip), false, ip);
  assert.equal(routable('1.1.1.1'), true);
});
