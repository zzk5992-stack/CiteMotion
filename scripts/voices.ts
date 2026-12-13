/** Rebuild the synthetic example tracks after editing their narrations. */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { parseStory } from '../src/core/story.ts';
import { duration } from '../src/core/time.ts';
import { requireGrounded } from '../src/core/grounding.ts';
import { narrate } from '../src/local/speech.ts';
const ids = process.argv.slice(2);
await mkdir('public/audio', { recursive: true });
for (const id of ids.length ? ids : ['social', 'patch', 'noise', 'lora', 'map', 'informer']) {
  if (!/^[a-z]+$/.test(id)) throw new Error('Invalid name');
  for (const lang of ['en', 'zh']) {
    const p = 'examples/' + lang + '/' + id + '.json';
    const draft = parseStory(JSON.parse(await readFile(p, 'utf8')));
    requireGrounded(draft);
    const { story, audio } = await narrate(draft);
    const r = spawnSync(
      process.env.FFMPEG || 'ffmpeg',
      [
        '-loglevel',
        'error',
        '-y',
        '-i',
        'pipe:0',
        '-ar',
        '24000',
        '-ac',
        '1',
        '-q:a',
        '4',
        '-map_metadata',
        '-1',
        'public/audio/' + id + '-' + lang + '.mp3',
      ],
      { input: audio },
    );
    if (r.error || r.status !== 0) throw new Error('Check FFmpeg. ' + r.stderr?.toString().slice(-120));
    await writeFile(p, JSON.stringify(story, null, 2) + '\n');
    console.log(
      id,
      lang,
      duration(story).toFixed(2),
      story.scenes.map((s) => s.seconds.toFixed(1)).join(', '),
    );
  }
}
