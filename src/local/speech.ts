import { z } from 'zod';
import { language, text, type Story, parseStory } from '../core/story.ts';
import type { SpeechApi } from '../core/speech.ts';
import { apiNarration } from './remote-speech.ts';
import { python } from './bridge.ts';
import { PublicError } from './transport.ts';
export const speechSchema = z.strictObject({
  lines: z.array(text(320)).min(1).max(8),
  lang: language,
  voice: z.int().min(0).max(2),
});
type Job = z.infer<typeof speechSchema>;
const track = z.strictObject({ seconds: z.array(z.number().min(1.5).max(35)), wav: z.string().min(48) });
export async function speak(data: Job, signal?: AbortSignal) {
  const r = track.safeParse(
    JSON.parse((await python('voice', speechSchema.parse(data), signal)).toString('utf8')),
  );
  if (!r.success || r.data.seconds.length !== data.lines.length || !r.data.wav.startsWith('UklGR'))
    throw new PublicError('Invalid audio. / 音轨无效，请缩短分镜。');
  return r.data;
}
export async function narrate(story: Story, voice: number | SpeechApi = 0, signal?: AbortSignal) {
  const { seconds, wav } =
    typeof voice === 'object'
      ? await apiNarration({ config: voice, lines: story.scenes.map((s) => s.narration) }, { signal })
      : await speak({ lines: story.scenes.map((s) => s.narration), lang: story.lang, voice }, signal);
  const timed = parseStory({
    ...story,
    scenes: story.scenes.map((s, i) => ({ ...s, seconds: seconds[i] })),
  });
  return { story: timed, audio: Buffer.from(wav, 'base64') };
}
