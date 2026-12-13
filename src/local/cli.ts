import { lstat, readFile, writeFile, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { parseStory, paperSchema, language, type Story } from '../core/story.ts';
import { extractive, activity, makePrompt, planSchema, reviewPrompt } from '../core/planner.ts';
import { fromText, readPdf, maxBytes, parseArxiv } from '../core/extract.ts';
import { audit } from '../core/grounding.ts';
import { toSrt, duration } from '../core/time.ts';
import { connectionSchema, destination } from '../core/providers.ts';
import { proposeChange, rewriteInput, rewriteModes, rewritePrompt } from '../core/rewrite.ts';
import { generate, review, rewrite, testConnection } from './providers.ts';
import { serve, arxivPdf } from './server.ts';

const usage = `CiteMotion · local research shorts
  npm run studio                  build and serve on http://127.0.0.1:7860
  npm run cli -- serve [--port 7860]
  npm run cli -- sample --out out/toy.pdf
  npm run cli -- inspect PAPER.pdf
  npm run cli -- inspect PAPER.pdf --figures --out candidates.json --sheet review.png
  npm run cli -- draft candidates.json --picks 1,2 --out figures.story.json
  npm run cli -- draft NOTES.txt --lang zh --out out/notes.story.json
  npm run cli -- draft PAPER.pdf --angle method --picks 2,5,8 --prompt
  npm run cli -- draft PAPER.pdf --provider openai --model MODEL --send --out draft.json
  npm run cli -- rewrite draft.json --scene 2 --mode evidence --prompt
  npm run cli -- rewrite draft.json --scene 2 --mode shorten --provider mlx --send --out next.json
  npm run cli -- review draft.json --provider ollama --model MODEL --send
  npm run cli -- test --provider compatible --base http://127.0.0.1:11434/v1 --model MODEL --send
  npm run cli -- check examples/en/social.json
  npm run cli -- srt examples/en/social.json --out captions.srt
  Add --pdf ORIGINAL.pdf to render a story with selected PDF regions.
  npm run cli -- poster examples/en/social.json --time 3 --out poster.png
  npm run cli -- render examples/en/social.json --out short.mp4 --short 720 --fps 30
Input types: PDF, text, paper JSON or arxiv:ID. An arXiv ID requests that PDF from arxiv.org.
Draft defaults: source excerpts, --angle overview, --lang en. Models require --provider and --send.
Rewrite one scene: --scene NUMBER (from 1), --mode evidence|explain|shorten, optional --keep-timing.
Only explain and shorten send this scene's current wording alongside its excerpt.
Keys come from the environment. Never put secrets on the command line.
Render: FFmpeg required. --landscape, --voice auto|none|local|api, --speaker 0|1|2,
--short 360|540|720|1080, --fps 24|30|60, --srt FILE and --timed FILE are optional.
For --voice api set --speech-model and --speech-voice, CITEMOTION_SPEECH_BASE_URL and --send.
Outputs never overwrite existing files. Use --help to see this message.`;

// Fail before requesting paid work when a destination is already occupied.
// The later exclusive writes are still necessary if another process creates a file in between.
async function checkOutputs(paths: (string | undefined)[]) {
  const targets = paths.filter((q): q is string => q !== undefined).map((p) => resolve(p));
  if (new Set(targets).size !== targets.length)
    throw new Error('Use distinct filenames for all outputs.');
  for (const path of targets) {
    try {
      await lstat(path);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') continue;
      throw err;
    }
    throw new Error('File already exists. Choose a new output name.');
  }
}

async function main() {
  const {
    values: v,
    positionals: [cmd, file, ...extra],
  } = parseArgs({
    allowPositionals: true,
    options: {
      out: { type: 'string' },
      pdf: { type: 'string' },
      figures: { type: 'boolean' },
      sheet: { type: 'string' },
      provider: { type: 'string' },
      model: { type: 'string' },
      base: { type: 'string' },
      port: { type: 'string' },
      lang: { type: 'string' },
      angle: { type: 'string' },
      picks: { type: 'string' },
      scene: { type: 'string' },
      mode: { type: 'string' },
      'keep-timing': { type: 'boolean' },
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
  if (v.prompt && !['draft', 'review', 'rewrite'].includes(cmd))
    throw new Error('Use --prompt only for draft, review or rewrite.');
  if ((v.scene !== undefined || v.mode !== undefined || v['keep-timing']) && cmd !== 'rewrite')
    throw new Error('Use --scene, --mode and --keep-timing only with rewrite.');
  if ((v.figures || v.sheet) && cmd !== 'inspect')
    throw new Error('Use --figures and --sheet on inspect.');
  if (v.sheet && (!v.figures || !v.sheet.toLowerCase().endsWith('.png')))
    throw new Error('Use --figures and a PNG filename with --sheet');
  if (['draft', 'inspect', 'review', 'rewrite', 'render'].includes(cmd))
    await checkOutputs([
      v.out,
      ...(cmd === 'render' ? [v.srt, v.timed] : cmd === 'inspect' ? [v.sheet] : []),
    ]);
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
  if (cmd === 'sample') {
    if (file || !v.out || !/\.pdf$/i.test(v.out)) throw new Error('Use sample --out out/toy.pdf');
    const { examplePdf } = await import('../core/example.ts');
    return write(Buffer.from(examplePdf()));
  }
  if (!file) throw new Error('Specify a file. Use --help for options.');
  const json = (obj: unknown) => write(JSON.stringify(obj, null, 2) + '\n');
  async function read(limit = 1024 * 1024) {
    const info = await stat(file);
    if (!info.isFile() || info.size > limit) throw new Error('Check file type and size.');
    return readFile(file);
  }
  if (cmd === 'draft' || cmd === 'inspect') {
    const id = parseArxiv(file);
    const input = id ? await arxivPdf(id) : await read(maxBytes);
    let paper =
      id || /\.pdf$/i.test(file)
        ? await readPdf(await import('pdfjs-dist/legacy/build/pdf.mjs'), new Uint8Array(input))
        : /\.json$/i.test(file)
          ? paperSchema.parse(JSON.parse(input.toString('utf8')))
          : fromText(v.title ?? 'Notes', input.toString('utf8'));
    if (id && !paper.arxiv) paper.arxiv = id;
    if (v.title) paper.title = v.title;
    if (v.figures) {
      if (!paper.sha256 || !(id || /\.pdf$/i.test(file)))
        throw new Error('Select a PDF or arXiv ID with --figures.');
      const { scanFigures, withFigures } = await import('../core/gallery.ts');
      const { createCanvas } = await import('@napi-rs/canvas');
      const items = await scanFigures(
        await import('pdfjs-dist/legacy/build/pdf.mjs'),
        new Uint8Array(input),
        paper.sha256,
        (w, h) => createCanvas(w, h) as unknown as HTMLCanvasElement,
      );
      if (!items.length)
        throw new Error('No clear numbered captions. Use the manual PDF crop tool in Studio.');
      paper = paperSchema.parse(withFigures(paper, items, false).paper);
      if (v.sheet) {
        const cols = Math.min(3, items.length),
          width = 500,
          height = 330;
        const sheet = createCanvas(width * cols, height * Math.ceil(items.length / cols));
        const ctx = sheet.getContext('2d');
        ctx.fillStyle = '#e7eee6';
        ctx.fillRect(0, 0, sheet.width, sheet.height);
        items.forEach((item, i) => {
          const x = (i % cols) * width,
            y = Math.floor(i / cols) * height;
          ctx.fillStyle = '#15251e';
          ctx.font = 'bold 20px sans-serif';
          ctx.fillText(
            '#' + paper.evidence[i].id + '    ' + item.label + '    /    p. ' + item.page,
            x + 17,
            y + 35,
            width - 30,
          );
          const { image, width: w, height: h } = item.thumbnail;
          const scale = Math.min((width - 34) / w, (height - 66) / h);
          (ctx as unknown as CanvasRenderingContext2D).drawImage(
            image,
            x + (width - w * scale) / 2,
            y + 51 + (height - 66 - h * scale) / 2,
            w * scale,
            h * scale,
          );
        });
        await write(sheet.toBuffer('image/png'), v.sheet);
      }
      console.error(
        items.length +
          ' candidate(s). Verify crops and captions before use. The sheet contains original paper images.',
      );
    }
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
    case 'rewrite': {
      if (
        !v.scene ||
        !/^[1-8]$/.test(v.scene) ||
        v.picks !== undefined ||
        v.angle !== undefined ||
        v.lang !== undefined ||
        v.title !== undefined
      )
        throw new Error('Use rewrite FILE --scene NUMBER to edit one scene in the current language.');
      const mode = rewriteModes.find((m) => m === (v.mode ?? 'evidence'));
      if (!mode) throw new Error('Choose --mode evidence, explain or shorten.');
      const index = Number(v.scene) - 1;
      const input = rewriteInput(story, index, mode);
      if (v.prompt) return json(rewritePrompt(input));
      const result = await rewrite(connection(), input);
      const { next, findings } = proposeChange(story, index, result.words, v['keep-timing']);
      console.error(JSON.stringify({ scene: index + 1, mode, usage: result.usage, findings }));
      if (findings.some((f) => f.level === 'block')) process.exitCode = 2;
      return json(next);
    }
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
