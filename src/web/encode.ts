import {
  BufferTarget,
  CanvasSource,
  AudioBufferSource,
  Mp4OutputFormat,
  WebMOutputFormat,
  Output,
  canEncodeAudio,
  canEncodeVideo,
} from 'mediabunny';
import { duration } from '../core/time.ts';
import type { Story } from '../core/story.ts';
import { requireGrounded } from '../core/grounding.ts';
import { paintFrame, type Layout } from '../renderer/frame.ts';
import { tr } from './ui.ts';

import { requirePages, type Frames } from '../core/figures.ts';
export interface FilmSettings {
  pages?: Frames;
  ai?: boolean;
  layout: Layout;
  short: 540 | 720 | 1080;
  sound?: string;
  signal: AbortSignal;
  onFrame: (n: number, format: string) => void;
}
export async function exportMovie(
  story: Story,
  { layout, short, sound, signal, onFrame, pages, ai }: FilmSettings,
) {
  requireGrounded(story);
  requirePages(story, pages);
  const canvas = document.createElement('canvas');
  const long = Math.round((short / 9) * 16);
  const width = (canvas.width = layout === 'portrait' ? short : long);
  const height = (canvas.height = layout === 'portrait' ? long : short);
  const ctx = canvas.getContext('2d', { alpha: false })!;
  const fps = 30,
    frames = Math.ceil(duration(story) * fps - 1e-7);
  const size = { width, height, bitrate: short === 1080 ? 6200000 : short === 720 ? 3600000 : 2200000 };
  const soundOptions = { numberOfChannels: 1, sampleRate: 48000, bitrate: 112000 };
  const mp4 =
    (await canEncodeVideo('avc', size)) && (!sound || (await canEncodeAudio('aac', soundOptions)));
  if (
    !mp4 &&
    !((await canEncodeVideo('vp9', size)) && (!sound || (await canEncodeAudio('opus', soundOptions))))
  ) {
    throw new Error(
      tr(
        'No suitable WebCodecs encoder. Download the project and use the render command, or try another browser.',
        '当前浏览器不支持所需编码。请切换浏览器或导出项目，用本地命令渲染。',
      ),
    );
  }
  const format = mp4 ? 'mp4' : 'webm';
  onFrame(0, format);
  const target = new BufferTarget();
  const output = new Output({
    target,
    format: mp4 ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat(),
  });
  const video = new CanvasSource(canvas, {
    codec: mp4 ? 'avc' : 'vp9',
    bitrate: size.bitrate,
    keyFrameInterval: 2,
  });
  output.addVideoTrack(video, { frameRate: fps });
  const audio = sound
    ? new AudioBufferSource({ codec: mp4 ? 'aac' : 'opus', bitrate: soundOptions.bitrate })
    : undefined;
  if (audio) output.addAudioTrack(audio);
  await document.fonts.ready;
  signal.throwIfAborted();
  await output.start();
  try {
    if (sound && audio) {
      const response = await fetch(sound, { signal });
      if (!response.ok) throw new Error(tr('Voice track unavailable.', '配音读取失败。'));
      const offline = new OfflineAudioContext(1, Math.round(duration(story) * 48000), 48000);
      const clip = offline.createBufferSource();
      clip.buffer = await offline.decodeAudioData(await response.arrayBuffer());
      clip.connect(offline.destination);
      clip.start(0);
      await audio.add(await offline.startRendering());
      audio.close();
    }
    let last = 0;
    for (let i = 0; i < frames; i++) {
      signal.throwIfAborted();
      paintFrame(ctx, story, i / fps, { layout, frames: pages, ai });
      await video.add(i / fps, 1 / fps);
      if (performance.now() - last > 150) {
        onFrame(Math.floor((100 * i) / frames), format);
        last = performance.now();
        await new Promise<void>((done) => setTimeout(done, 0));
      }
    }
    video.close();
    await output.finalize();
    signal.throwIfAborted();
    if (!target.buffer?.byteLength) throw new Error(tr('Empty output.', '未能编码视频。'));
    onFrame(100, format);
    return { blob: new Blob([target.buffer], { type: 'video/' + format }), format };
  } catch (err) {
    await output.cancel().catch(() => {});
    throw err;
  } finally {
    canvas.width = canvas.height = 0;
  }
}
