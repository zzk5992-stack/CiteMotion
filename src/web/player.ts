import { at, clamp, clock, duration, sceneStart } from '../core/time.ts';
import { evidenceOf, type Story } from '../core/story.ts';
import { palettes } from '../renderer/paint.ts';
import { checkArt } from '../core/grounding.ts';
import { paintFrame, type Interaction } from '../renderer/frame.ts';
import { el, esc, icon, ico, tr, toast, on } from './ui.ts';

type Handlers = {
  scene?: (i: number) => void;
  move?: (dir: number, playing: boolean) => void;
  end?: () => boolean;
  resume?: () => void;
};
const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
export class Player {
  frames?: import('../core/figures.ts').Frames;
  story: Story;
  host: HTMLElement;
  time = 0;
  playing = false;
  muted = false;
  speed = 1;
  interaction?: Interaction;
  private safe: Story;
  private hooks: Handlers;
  private ctx: CanvasRenderingContext2D;
  private audio = new Audio();
  private sound = false;
  private start = 0;
  private frameId = 0;
  private lastIndex = -1;
  private pending = 0;
  private total = 0;
  private range: HTMLInputElement;
  private current: HTMLElement;
  private playButton: HTMLButtonElement;
  private speaker: HTMLButtonElement;
  private ambient = false;
  private closed = false;
  private onHide = () => {
    if (document.hidden) this.pause();
  };
  constructor(
    host: HTMLElement,
    story: Story,
    track: string | undefined,
    hooks: Handlers = {},
    ambient = false,
  ) {
    this.host = host;
    this.hooks = hooks;
    this.story = story;
    this.safe = story;
    host.innerHTML = `<div class="player">
  <button class="picture" aria-label="${tr('Play or pause', '播放或暂停')}"><canvas width="720" height="1280"></canvas><span class="start">${icon('play', 22)}</span></button>
  <div class="transport">
   <div class="scrub"><div class="ticks"></div><input type="range" min="0" max="1000" step="1" value="0" aria-label="${tr('Seek', '播放进度')}"/></div>
   <div class="keys">${ico('play', 'play', tr('Play', '播放'))}${ico('sound', 'volume', tr('Mute', '静音'))}<span class="clock"></span><span class="grow"></span><button class="speed" aria-label="${tr('Change playback speed', '调整播放速度')}">1×</button>${ico('full', 'screen', tr('Fullscreen', '全屏'))}</div>
  </div></div>`;
    this.ctx = el<HTMLCanvasElement>('canvas', host).getContext('2d', { alpha: false })!;
    this.range = el<HTMLInputElement>('.scrub input', host);
    this.current = el('.clock', host);
    this.playButton = el('[data-action=play]', host);
    this.speaker = el('[data-action=sound]', host);
    this.range.oninput = () => this.seek((+this.range.value / 1000) * this.total);
    on(host, '[data-action=play]', () => this.toggle());
    on(host, '[data-action=sound]', () => {
      this.setMuted(!this.muted);
      if (!this.playing && !this.muted) this.play();
    });
    on(host, '.speed', () => this.setSpeed(this.speed >= 2 ? 0.75 : this.speed + 0.25));
    const box = el('.player', host);
    on(host, '[data-action=full]', () => {
      if (document.fullscreenElement) void document.exitFullscreen();
      else if (box.requestFullscreen) void box.requestFullscreen().catch(() => this.immersive(box));
      else this.immersive(box);
    });
    const surface = el('.picture', host);
    let startY = 0,
      startX = 0,
      swipe = false,
      blockUntil = 0,
      accum = 0,
      lastWheel = 0;
    surface.onclick = () => {
      if (!swipe) this.toggle();
      swipe = false;
    };
    if (hooks.move) {
      surface.classList.add('swipe');
      surface.addEventListener(
        'touchstart',
        (ev) => {
          startY = ev.touches[0].clientY;
          startX = ev.touches[0].clientX;
          swipe = false;
        },
        { passive: true },
      );
      surface.addEventListener(
        'touchend',
        (ev) => {
          const dy = startY - ev.changedTouches[0].clientY,
            dx = startX - ev.changedTouches[0].clientX;
          if (Math.abs(dy) > 56 && Math.abs(dy) > Math.abs(dx) * 1.2) {
            swipe = true;
            hooks.move?.(Math.sign(dy), this.playing);
          }
        },
        { passive: true },
      );
      surface.addEventListener(
        'wheel',
        (ev) => {
          if (ev.ctrlKey || !ev.deltaY || Math.abs(ev.deltaY) < Math.abs(ev.deltaX)) return;
          ev.preventDefault();
          const now = performance.now();
          if (now < blockUntil) return;
          if (now - lastWheel > 210) accum = 0;
          lastWheel = now;
          accum += ev.deltaY * (ev.deltaMode ? 22 : 1);
          if (Math.abs(accum) > 65) {
            blockUntil = now + 970;
            hooks.move?.(Math.sign(accum), this.playing);
            accum = 0;
          }
        },
        { passive: false },
      );
    }
    this.audio.preload = 'metadata';
    this.audio.onended = () => {
      if (this.playing) this.finish();
    };
    this.audio.onerror = () => {
      if (!this.closed && this.sound) {
        this.sound = false;
        this.start = performance.now() - (this.time * 1000) / this.speed;
        this.controls();
        toast(tr('Audio unavailable. Playing with captions.', '音轨暂时不可用，已切换为字幕。'));
      }
    };
    this.ambient = ambient;
    this.load(story, track);
    document.addEventListener('visibilitychange', this.onHide);
  }
  private immersive(box: HTMLElement) {
    box.classList.toggle('immersive');
  }
  load(story: Story, track?: string, time = 0) {
    this.pause();
    this.story = story;
    this.host.style.setProperty('--film-bg', palettes[story.palette].base);

    this.safe = {
      ...story,
      scenes: story.scenes.map((s) => {
        let valid = true;
        checkArt(s.art, evidenceOf(story, s).text, () => (valid = false));
        return valid ? s : { ...s, art: { kind: 'passage' } };
      }),
    };
    this.total = duration(story);
    this.sound = Boolean(track);
    if (track) {
      if (this.audio.getAttribute('src') !== track) this.audio.src = track;
    } else {
      this.audio.removeAttribute('src');
      this.audio.load();
    }
    this.interaction = undefined;
    this.lastIndex = -1;
    el('.ticks', this.host).innerHTML = story.scenes
      .map(
        (s, i) =>
          `<button aria-label="${esc(s.title)}" title="${esc(s.title)}" data-go="${i}" style="left:${(100 * sceneStart(story, i)) / this.total}%"></button>`,
      )
      .join('');
    on(this.host, '[data-go]', (n) => this.goto(Number(n.dataset.go)));
    this.seek(time);
    this.controls();
    if (this.ambient && !reduced.matches && time === 0) this.idle();
  }
  private idle() {
    let then = 0;
    const loop = (now: number) => {
      if (this.closed || this.playing || this.interaction || this.time !== 0 || reduced.matches) return;
      if (now - then > 47 && !document.hidden) {
        paintFrame(this.ctx, this.safe, 0, { ambient: now / 1000, frames: this.frames });
        then = now;
      }
      this.frameId = requestAnimationFrame(loop);
    };
    this.frameId = requestAnimationFrame(loop);
  }
  setMuted(muted: boolean) {
    this.audio.muted = this.muted = muted;
    this.controls();
  }
  setSpeed(speed: number) {
    this.speed = this.audio.playbackRate = speed;
    this.start = performance.now() - (1000 * this.time) / speed;
    el('.speed', this.host).textContent = speed + '×';
  }
  get index() {
    return at(this.story, this.time).index;
  }
  private controls() {
    const label = this.playing
      ? tr('Pause', '暂停')
      : this.time >= this.total
        ? tr('Replay', '重播')
        : tr('Play', '播放');
    this.playButton.setAttribute('aria-label', label);
    this.playButton.title = label;
    this.playButton.innerHTML = icon(
      this.playing ? 'pause' : this.time >= this.total ? 'reset' : 'play',
      19,
    );
    this.speaker.disabled = !this.sound;
    this.speaker.setAttribute(
      'aria-label',
      (this.speaker.title = this.sound
        ? this.muted
          ? tr('Unmute', '取消静音')
          : tr('Mute', '静音')
        : tr('Captions only', '只有字幕')),
    );
    this.speaker.innerHTML = icon(this.muted || !this.sound ? 'mute' : 'volume', 18);
    this.host.classList.toggle('stopped', !this.playing && !this.interaction);
    this.host.classList.toggle('trying', !!this.interaction);
  }
  seek(pos: number) {
    this.time = clamp(pos, 0, this.total);
    if (this.interaction) {
      this.interaction = undefined;
      this.hooks.resume?.();
    }
    this.start = performance.now() - (1000 * this.time) / this.speed;
    if (this.sound) this.audio.currentTime = this.time;
    this.draw();
    this.controls();
  }
  goto(index: number) {
    if (index >= 0 && index < this.story.scenes.length) this.seek(sceneStart(this.story, index));
  }
  try(values: Interaction) {
    this.pause();
    this.interaction = values;
    this.draw();
    this.controls();
  }
  restore() {
    this.interaction = undefined;
    this.controls();
    this.draw();
    this.hooks.resume?.();
  }
  play() {
    if (this.playing || this.closed) return;
    if (this.interaction) this.restore();
    if (this.time >= this.total - 0.018) this.seek(0);
    this.playing = true;
    this.start = performance.now() - (1000 * this.time) / this.speed;
    this.controls();
    const seq = ++this.pending;
    if (this.sound) {
      this.audio.currentTime = this.time;
      this.audio.playbackRate = this.speed;
      void this.audio.play().catch(() => {
        if (seq !== this.pending || this.closed || !this.sound) return;
        this.pause();
        toast(tr('Press play to start the audio.', '请点击播放以启用音频。'));
      });
    }
    cancelAnimationFrame(this.frameId);
    this.frameId = requestAnimationFrame(this.tick);
  }
  pause() {
    ++this.pending;
    cancelAnimationFrame(this.frameId);
    this.audio.pause();
    this.playing = false;
    this.controls();
  }
  toggle() {
    if (this.playing) this.pause();
    else this.play();
  }
  private finish() {
    this.pause();
    this.time = this.total;
    this.draw();
    this.controls();
    this.hooks.end?.();
  }
  private tick = (now: number) => {
    if (!this.playing || this.closed) return;
    const pos = this.sound ? this.audio.currentTime : ((now - this.start) * this.speed) / 1000;
    if (pos >= this.total) {
      this.finish();
      return;
    }
    if (pos >= 0) {
      this.time = pos;
      this.draw();
    }
    this.frameId = requestAnimationFrame(this.tick);
  };
  draw() {
    if (this.closed) return;
    const { index, scene } = at(this.story, this.time);
    if (this.lastIndex !== index) {
      this.lastIndex = index;
      this.hooks.scene?.(index);
      this.ctx.canvas.setAttribute('aria-label', scene.title + ' · ' + scene.narration);
    }
    paintFrame(this.ctx, this.safe, this.time, { interactive: this.interaction, frames: this.frames });
    const percent = (100 * this.time) / this.total;
    this.range.value = String(Math.round(10 * percent));
    this.range.style.setProperty('--seek', percent + '%');
    const readout = clock(this.time) + ' / ' + clock(this.total);
    if (this.current.textContent !== readout) {
      this.current.textContent = readout;
      this.range.setAttribute('aria-valuetext', readout);
    }
  }
  close() {
    this.closed = true;
    this.pause();
    document.removeEventListener('visibilitychange', this.onHide);
    this.audio.onerror = null;
    this.audio.removeAttribute('src');
    this.audio.load();
  }
}
