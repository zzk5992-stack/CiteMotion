import { readFile, writeFile, stat } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { parseStory, paperSchema, language, type Story } from '../core/story.ts';
import { extractive, activity, makePrompt, planSchema, reviewPrompt } from '../core/planner.ts';
import { fromText, readPdf, maxBytes, parseArxiv } from '../core/extract.ts';
import { audit } from '../core/grounding.ts';
import { toSrt, duration } from '../core/time.ts';
import { connectionSchema, destination } from '../core/providers.ts';
import { generate, review, testConnection } from './providers.ts';
import { serve, arxivPdf } from './server.ts';

const usage = `CiteMotion · local research shorts
  npm run studio                  build and serve on http://127.0.0.1:7860
  npm run cli -- serve [--port 7860]
  npm run cli -- inspect PAPER.pdf
  npm run cli -- draft NOTES.txt --lang zh --out out/notes.story.json
  npm run cli -- draft PAPER.pdf --angle method --picks 2,5,8 --prompt
  npm run cli -- draft PAPER.pdf --provider openai --model MODEL --send --out draft.json
  npm run cli -- review draft.json --provider ollama --model MODEL --send
  npm run cli -- test --provider compatible --base http://127.0.0.1:11434/v1 --model MODEL --send
  npm run cli -- check examples/en/social.json
  npm run cli -- srt examples/en/social.json --out captions.srt
  Add --pdf ORIGINAL.pdf to render a story with selected PDF regions.
  npm run cli -- poster examples/en/social.json --time 3 --out poster.png
  npm run cli -- render examples/en/social.json --out short.mp4 --short 720 --fps 30
Input types: PDF, text, paper JSON or arxiv:ID. An arXiv ID requests that PDF from arxiv.org.
Draft defaults: source excerpts, --angle overview, --lang en. Models require --provider and --send.
Keys come from the environment. Never put secrets on the command line.
Render: FFmpeg required. --landscape, --voice auto|none|local|api, --speaker 0|1|2,
--short 360|540|720|1080, --fps 24|30|60, --srt FILE and --timed FILE are optional.
For --voice api set --speech-model and --speech-voice, CITEMOTION_SPEECH_BASE_URL and --send.
Outputs never overwrite existing files. Use --help to see this message.`;

async function main() {
  const {
    values: v,
    positionals: [cmd, file, ...extra],
  } = parseArgs({
    allowPositionals: true,
    options: {
      out: { type: 'string' },
      pdf: { type: 'string' },
      provider: { type: 'string' },
      model: { type: 'string' },
      base: { type: 'string' },
      port: { type: 'string' },
      lang: { type: 'string' },
      angle: { type: 'string' },
      picks: { type: 'string' },
      title: { type: 'string' },
      time: { type: 'string' },
      fps: { type: 'string' },
      short: { type: 'string' },
      voice: { type: 'string' },
      'speech-model': { type: 'string' },
      'speech-voice': { type: 'string' },
      speaker: { type: 'string' },
      srt: { type: 'string' },
      timed: { type: 'string' },
      send: { type: 'boolean' },
      prompt: { type: 'boolean' },
      landscape: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (!cmd || v.help || cmd === 'help') {
    console.log(usage);
    return;
  }
  if (extra.length) throw new Error('Unexpected argument. Quote file names containing spaces.');
  if (cmd === 'serve') {
    const { origin } = await serve(Number(v.port ?? process.env.PORT ?? 7860));
    console.log('CiteMotion Studio · ' + origin + '/');
    return;
  }
  const connection = () => {
    if (!v.send)
      throw new Error('Preview with --prompt. Then add --send to invoke the selected provider.');
    const validated = connectionSchema.safeParse({
      provider: v.provider,
      model: v.model ?? (v.provider === 'mlx' ? 'local' : undefined),
      base: v.provider === 'compatible' ? (v.base ?? process.env.CITEMOTION_BASE_URL) : undefined,
    });
    if (!validated.success) throw new Error('Specify a valid --provider and --model.');
    const c = validated.data;
    if (c.provider === 'compatible' && !c.base) throw new Error('Set --base or CITEMOTION_BASE_URL');
    if (v.base && c.provider !== 'compatible') throw new Error('Use --provider compatible with --base.');
    console.error('Selected provider · ' + c.provider + ' · ' + c.model);
    return c;
  };
  if (cmd === 'test') {
    const c = connection();
    const r = await testConnection(c);
    console.log(JSON.stringify({ destination: destination(c), ...r }));
    return;
  }
  if (!file) throw new Error('Specify a file. Use --help for options.');
  const write = async (content: string | Buffer, path = v.out) => {
    if (!path) {
      if (typeof content === 'string') process.stdout.write(content);
      else throw new Error('Set --out');
      return;
    }
    const { mkdir } = await import('node:fs/promises');
    const { dirname } = await import('node:path');
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, content, { flag: 'wx', mode: 0o600 });
  };
  const json = (obj: unknown) => write(JSON.stringify(obj, null, 2) + '\n');
  async function read(limit = 1024 * 1024) {
    const info = await stat(file);
    if (!info.isFile() || info.size > limit) throw new Error('Check file type and size.');
    return readFile(file);
  }
  if (cmd === 'draft' || cmd === 'inspect') {
    const id = parseArxiv(file);
    const input = id ? await arxivPdf(id) : await read(maxBytes);
    const paper =
      id || /\.pdf$/i.test(file)
        ? await readPdf(await import('pdfjs-dist/legacy/build/pdf.mjs'), new Uint8Array(input))
        : /\.json$/i.test(file)
          ? paperSchema.parse(JSON.parse(input.toString('utf8')))
          : fromText(v.title ?? 'Notes', input.toString('utf8'));
    if (id && !paper.arxiv) paper.arxiv = id;
    if (v.title) paper.title = v.title;
    if (cmd === 'inspect') return json(paper);
    const plan = planSchema.parse({
      paper,
      lang: language.parse(v.lang ?? 'en'),
      angle: v.angle ?? 'overview',
      picks: v.picks?.split(',').map(Number),
    });
    if (v.prompt) return json(makePrompt(plan));
    if (!v.provider && (v.send || v.model || v.base))
      throw new Error('Specify --provider with model options.');
    const result = v.provider
      ? await generate(connection(), plan)
      : { story: extractive(plan), usage: undefined };
    console.error(JSON.stringify({ usage: result.usage, ...activity(result.story) }));
    return json(result.story);
  }
  const story: Story = parseStory(JSON.parse((await read()).toString('utf8')));
  switch (cmd) {
    case 'check': {
      const checks = activity(story);
      if (checks.blocking) process.exitCode = 2;
      return json({ seconds: duration(story), ...checks, findings: audit(story) });
    }
    case 'srt':
      return write(toSrt(story));
    case 'review': {
      if (v.prompt) return json(reviewPrompt(story));
      return json(await review(connection(), story));
    }
    case 'poster':
    case 'render': {
      const { poster, encode } = await import('./encode.ts');
      const short = Number(v.short ?? 720);
      const fps = Number(v.fps ?? 30);
      const speaker = Number(v.speaker ?? 0);
      const voice = v.voice ?? 'auto';
      if (
        ![360, 540, 720, 1080].includes(short) ||
        ![24, 30, 60].includes(fps) ||
        ![0, 1, 2].includes(speaker) ||
        !['auto', 'local', 'none', 'api'].includes(voice)
      )
        throw new Error('Check resolution, FPS, voice and speaker.');
      const layout = v.landscape ? 'landscape' : 'portrait';
      const { figurePages, pageImages } = await import('../core/figures.ts');
      let images;
      if (figurePages(story).length && v.pdf && story.paper.sha256) {
        if ((await stat(v.pdf)).size > maxBytes) throw new Error('PDF must be ≤ 40 MB');
        const { createCanvas } = await import('@napi-rs/canvas');
        images = await pageImages(
          await import('pdfjs-dist/legacy/build/pdf.mjs'),
          new Uint8Array(await readFile(v.pdf)),
          story.paper.sha256,
          figurePages(story),
          (w, h) => createCanvas(w, h) as unknown as HTMLCanvasElement,
        );
      }
      if (cmd === 'poster') {
        const time = Number(v.time ?? 1.5);
        if (!Number.isFinite(time) || time < 0 || time > duration(story))
          throw new Error('Choose a time inside the film.');
        return write(poster(story, time, layout, short, images));
      }
      if (!v.out) throw new Error('Choose an MP4 file with --out');
      if (
        voice === 'api' &&
        (!v.send || !v['speech-model'] || !v['speech-voice'] || !process.env.CITEMOTION_SPEECH_BASE_URL)
      )
        throw new Error(
          'Speech API requires --send, --speech-model, --speech-voice and CITEMOTION_SPEECH_BASE_URL',
        );
      const result = await encode(story, {
        frames: images,
        layout,
        out: v.out,
        short: short as 360 | 540 | 720 | 1080,
        fps: fps as 24 | 30 | 60,
        voice:
          voice === 'api'
            ? {
                base: process.env.CITEMOTION_SPEECH_BASE_URL!,
                model: v['speech-model']!,
                voice: v['speech-voice']!,
              }
            : (voice as 'auto' | 'local' | 'none'),
        speaker,
        progress: (n) => {
          if (n % 10 === 0) console.error(n + '%');
        },
      });
      const { story: timed, ...metadata } = result;
      if (v.srt) await write(toSrt(timed), v.srt);
      if (v.timed) await write(JSON.stringify(timed, null, 2) + '\n', v.timed);
      console.log(JSON.stringify(metadata));
      return;
    }
    default:
      throw new Error('Unknown command. Use --help.');
  }
}
main().catch((error) => {
  const message = error instanceof Error ? error.message : 'Failed';
  console.error(
    'CiteMotion · ' + (error?.name === 'ZodError' ? 'Invalid arguments or story fields.' : message),
  );
  process.exitCode = 1;
});
