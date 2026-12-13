import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apiNarration } from '../src/local/remote-speech.ts';
const config = { model: 'speaker-model', voice: 'test', base: 'https://example.org/v1' };
const lines = ['Sentence one.', 'Sentence two.'];
const track = Buffer.alloc(48000);
for (let i = 0; i < 24000; i++) track.writeInt16LE(Math.round(11000 * Math.sin(i * 0.2)), i * 2);
const response = { body: track, status: 200, mime: 'audio/pcm' };
test('speech sends each narration once and returns aligned WAV', async () => {
  const seen: string[] = [];
  const { seconds, wav } = await apiNarration(
    { config, lines },
    {
      send: async (c) => {
        assert.equal(c.url.href, config.base + '/audio/speech');
        const msg = JSON.parse(c.body!);
        assert.deepEqual(Object.keys(msg).sort(), ['input', 'model', 'response_format', 'voice']);
        assert.equal(msg.response_format, 'pcm');
        seen.push(msg.input);
        return response;
      },
    },
  );
  assert.deepEqual(seen, lines);
  assert.deepEqual(seconds, [1.6, 1.6]);
  const wavFile = Buffer.from(wav, 'base64');
  assert.equal(wavFile.toString('ascii', 0, 4), 'RIFF');
  assert.equal(wavFile.readUInt32LE(24), 24000);
  assert.equal(wavFile.length, 44 + 3.2 * 48000);
});
test('speech disallows malformed audio, private destinations, silent input and partial results', async () => {
  for (const bad of [
    { ...response, status: 402 },
    { ...response, mime: 'application/json' },
    { ...response, body: Buffer.alloc(48000) },
  ]) {
    let count = 0;
    await assert.rejects(
      apiNarration(
        { config, lines },
        {
          send: async () => {
            count++;
            return bad;
          },
        },
      ),
    );
    assert.equal(count, 1);
  }
  await assert.rejects(
    apiNarration(
      { config: { ...config, base: 'http://10.0.0.1/v1' }, lines },
      { send: async () => response },
    ),
  );
  const ctl = new AbortController();
  let sent = 0;
  await assert.rejects(
    apiNarration(
      { config, lines },
      {
        signal: ctl.signal,
        send: async () => {
          sent++;
          ctl.abort();
          return response;
        },
      },
    ),
  );
  assert.equal(sent, 1);
});
