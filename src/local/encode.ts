import { requirePages, type Frames } from '../core/figures.ts';
import { join, dirname, resolve, extname } from 'node:path';
import { access, copyFile, constants, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { paintFrame, type Layout } from '../renderer/frame.ts';
import { newCanvas } from './canvas.ts';
import { root } from './bridge.ts';
import { narrate } from './speech.ts';
import { sampleTrack } from '../core/catalog.ts';
import type { Story } from '../core/story.ts';
import { duration } from '../core/time.ts';
import { requireGrounded } from '../core/grounding.ts';

export type EncodeOptions = {
  out: string;
  frames?: Frames;
  layout?: Layout;
  short?: 360 | 540 | 720 | 1080;
  fps?: 24 | 30 | 60;
  voice?: 'auto' | 'none' | 'local' | import('../core/speech.ts').SpeechApi;
  speaker?: number;
  progress?: (percent: number) => void;
  signal?: AbortSignal;
};
export function poster(
  s: Story,
  time: number,
  layout: Layout = 'portrait',
  short = 720,
  frames?: Frames,
) {
  requirePages(s, frames);
  requireGrounded(s);
  const { ctx, canvas } = newCanvas(layout, short);
  paintFrame(ctx, s, time, { layout, frames });
  return canvas.toBuffer('image/png');
}
export async function encode(input: Story, opt: EncodeOptions) {
  requireGrounded(input);
  requirePages(input, opt.frames);
  const { layout = 'portrait', fps = 30, short = 720, voice = 'auto', signal } = opt;
  const dest = resolve(opt.out),
    folder = dirname(dest);
  if (extname(dest).toLowerCase() !== '.mp4') throw new Error('Choose an .mp4 destination');
  await mkdir(folder, { recursive: true });
  if (
    await access(dest).then(
      () => true,
      () => false,
    )
  )
    throw new Error('File already exists. Choose another output name.');
  const temp = await mkdtemp(join(folder, '.citemotion-'));
  try {
    const ffmpeg = process.env.FFMPEG || 'ffmpeg';
    let story = input;
    const bundled = sampleTrack(input);
    let sound = voice === 'auto' && bundled ? join(root, 'public', bundled) : undefined;
    if (voice === 'local' || typeof voice === 'object') {
      // Avoid paying for a speech job when this machine cannot encode the resulting film.
      signal?.throwIfAborted();
      const probe = await promisify(execFile)(ffmpeg, ['-hide_banner', '-encoders'], {
        signal,
        timeout: 10000,
      }).catch(() => undefined);
      signal?.throwIfAborted();
      if (!probe || !/\slibx264\s/.test(probe.stdout) || !/\saac\s/.test(probe.stdout))
        throw new Error('FFmpeg with libx264 and AAC is required. No speech job started.');
      const spoken = await narrate(input, typeof voice === 'object' ? voice : opt.speaker, signal);
      story = spoken.story;
      sound = join(temp, 'track.wav');
      await writeFile(sound, spoken.audio);
    }
    signal?.throwIfAborted();
    const { ctx, canvas } = newCanvas(layout, short);
    const { width, height } = canvas;
    const file = join(temp, 'film.mp4');
    const frames = Math.ceil(duration(story) * fps - 1e-7);
    const args = [
      '-nostdin',
      '-v',
      'error',
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgba',
      '-s',
      width + 'x' + height,
      '-r',
      String(fps),
      '-i',
      'pipe:0',
      ...(sound
        ? ['-i', sound, '-map', '0:v:0', '-map', '1:a:0', '-c:a', 'aac', '-b:a', '112k', '-ar', '48000']
        : ['-an']),
      '-map_metadata',
      '-1',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-crf',
      '18',
      '-preset',
      'veryfast',
      '-threads',
      '4',
      '-movflags',
      '+faststart',
      file,
    ];
    const proc = spawn(ffmpeg, args, {
      stdio: ['pipe', 'ignore', 'pipe'],
      signal,
    });
    let failure = '',
      closed = false;
    proc.stderr.on('data', (chunk: Buffer) => {
      failure = (failure + chunk.toString()).slice(-320);
    });
    proc.stdin.on('error', () => {
      closed = true;
    });
    // Attach immediately so an absent encoder cannot produce an unhandled rejection.
    const finished = new Promise<number | null>((res) => {
      proc.once('error', () => {
        closed = true;
        res(null);
      });
      proc.once('close', (code) => {
        closed = true;
        res(code);
      });
    });
    try {
      for (let i = 0, last = -1; i < frames && !closed; i++) {
        signal?.throwIfAborted();
        paintFrame(ctx, story, i / fps, { layout, frames: opt.frames, ai: !!sound });
        // The native buffer points at the surface. Await the write before painting the next frame.
        await new Promise<void>((resolveWrite, rejectWrite) => {
          proc.stdin.write(canvas.data(), (err) => (err ? rejectWrite(err) : resolveWrite()));
        });
        const next = Math.floor((100 * i) / frames);
        if (next !== last) {
          last = next;
          opt.progress?.(next);
        }
      }
      proc.stdin.end();
      const code = await finished;
      signal?.throwIfAborted();
      if (code !== 0)
        throw new Error('FFmpeg failed. Install FFmpeg with libx264 or set FFMPEG. ' + failure);
      await copyFile(file, dest, constants.COPYFILE_EXCL);
      opt.progress?.(100);
      return { story, audio: !!sound, frames, width, height, fps, seconds: duration(story) };
    } catch (err) {
      if (!closed) proc.kill();
      await finished;
      if (closed && (err as NodeJS.ErrnoException).code === 'EPIPE')
        throw new Error('Check FFmpeg and libx264. ' + failure);
      throw err;
    }
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}
