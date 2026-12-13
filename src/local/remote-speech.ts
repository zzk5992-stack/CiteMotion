import { speechRequest, type SpeechRequest } from '../core/speech.ts';
import { checkedBase, PublicError, transport, type Transport } from './transport.ts';
const rate = 24000;
const wavHeader = (samples: number) => {
  const b = Buffer.alloc(44);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + samples * 2, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24);
  b.writeUInt32LE(rate * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(samples * 2, 40);
  return b;
};
function checkTrack(bytes: Buffer, mime?: string) {
  const approved = ['audio/pcm', 'audio/x-pcm', 'audio/raw', 'application/octet-stream', 'audio/s16le'];
  const head = bytes.toString('ascii', 0, 4);
  if (
    !mime ||
    !approved.includes(mime.toLowerCase().split(';')[0].trim()) ||
    bytes.length % 2 !== 0 ||
    bytes.length < rate * 0.2 ||
    bytes.length > 34 * rate * 2 ||
    /^(?:RIFF|ID3|OggS|fLaC)/.test(head)
  )
    throw new PublicError('Expected raw 24 kHz mono PCM16. / 接口需返回 24 kHz 单声道 PCM16 原始音频。');
  let peak = 0;
  for (let n = 0; n < bytes.length; n += 2) peak = Math.max(peak, Math.abs(bytes.readInt16LE(n)));
  if (peak < 20) throw new PublicError('Silent audio received. / 返回了空白音轨。');
}
/** Speech has distinct credentials. A text provider key is never used here. */
export async function apiNarration(
  request: SpeechRequest,
  { signal, send = transport }: { signal?: AbortSignal; send?: Transport } = {},
) {
  const { config, lines } = speechRequest.parse(request);
  const base = config.base.replace(/\/+$/, '');
  checkedBase(base);
  const key =
    config.key ||
    (base === process.env.CITEMOTION_SPEECH_BASE_URL?.replace(/\/+$/, '')
      ? process.env.CITEMOTION_SPEECH_API_KEY
      : '');
  if (key && !/^[!-~]{1,1024}$/.test(key)) throw new PublicError('Invalid speech credential.');
  const pieces: Buffer[] = [],
    seconds: number[] = [];
  let total = 0;
  for (const [i, input] of lines.entries()) {
    signal?.throwIfAborted();
    const { status, body, mime } = await send({
      url: new URL(base + '/audio/speech'),
      method: 'POST',
      signal,
      limit: rate * 70,
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/octet-stream, audio/pcm',
        ...(key ? { Authorization: 'Bearer ' + key } : {}),
      },
      body: JSON.stringify({ model: config.model, voice: config.voice, input, response_format: 'pcm' }),
    });
    if (status !== 200 || (key && key.length >= 8 && body.includes(key)))
      throw new PublicError(
        'Speech request ' + (i + 1) + ' failed (HTTP ' + status + '). / 语音接口返回异常，已停止。',
      );
    checkTrack(body, mime);
    const count = Math.max(1.5 * rate, Math.ceil((body.length / 2 + 0.6 * rate) / 800) * 800);
    const padded = Buffer.alloc(count * 2);
    body.copy(padded, Math.floor(0.17 * rate) * 2);
    seconds.push(count / rate);
    pieces.push(padded);
    total += count;
  }
  return { seconds, wav: Buffer.concat([wavHeader(total), ...pieces]).toString('base64') };
}
