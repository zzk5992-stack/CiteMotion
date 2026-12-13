import { audioSignature, sampleTrack } from '../core/catalog.ts';
import type { Story } from '../core/story.ts';
import { retainFocus, toRequest } from '../core/edit.ts';
import { type ModelUse, type RequestPlan, type ReviewResult } from '../core/planner.ts';
import { blank, choose, type ModelState } from './connections.ts';
import { local } from './api.ts';

export type Panel = 'edit' | 'review' | 'export';
type Revision = { story: Story; label: string; use?: ModelUse };
type Recording = { ai: boolean; url: string; blob: Blob; ext: string; signature: string };
export class Workspace {
  story: Story;
  label: string;
  plan: RequestPlan;
  panel: Panel = 'edit';
  use?: ModelUse;
  review?: ReviewResult;
  reviewed: number[] = [];
  previous: Revision[] = [];
  author: ModelState = blank();
  critic: ModelState = blank();
  rewriter: ModelState = blank();
  index = 0;
  private audio?: Recording;
  frames = new Map<string, import('../core/figures.ts').PageImage>();
  private source?: { url: string; hash: string; file: Blob };
  paperFile() {
    return this.source?.hash === this.story.paper.sha256 ? this.source?.file : undefined;
  }
  constructor(story: Story, label: string) {
    this.story = structuredClone(story);
    this.label = label;
    this.plan = toRequest(this.story);
    if (local?.mlx) choose(this.author, 'mlx');
    choose(this.critic, local?.mlx ? 'same' : 'paste');
  }
  audioURL() {
    if (this.audio && this.audio.signature === audioSignature(this.story)) return this.audio.url;
    return sampleTrack(this.story);
  }
  recording() {
    return this.audio?.url === this.audioURL() ? this.audio : undefined;
  }
  loadAssets(assets?: import('./pack.ts').Assets) {
    if (this.audio) URL.revokeObjectURL(this.audio.url);
    this.audio = undefined;
    if (assets?.track) {
      const { blob, ext, ai } = assets.track;
      this.attachAudio(blob, ext, ai);
    }
    // A saved crop is sufficient for playback. Editing its extent requires the full paper.
    if (assets) for (const [key, image] of assets.frames) this.frames.set(key, image);
  }
  attachAudio(blob: Blob, ext: string, ai = false) {
    if (this.audio) URL.revokeObjectURL(this.audio.url);
    this.audio = {
      ai,
      url: URL.createObjectURL(blob),
      blob,
      ext,
      signature: audioSignature(this.story),
    };
  }
  attachPaper(file: Blob, hash: string) {
    if (this.source) URL.revokeObjectURL(this.source.url);
    if (hash !== this.source?.hash) this.frames.clear();
    this.source = { url: URL.createObjectURL(file), hash, file };
  }
  sourcePage(n: number) {
    return this.source && this.source.hash === this.story.paper.sha256
      ? this.source.url + '#page=' + n
      : undefined;
  }
  replace(story: Story, label: string, use?: ModelUse, retainSelection = false) {
    if (retainSelection) story = retainFocus(this.story, structuredClone(story));
    if (JSON.stringify(this.story) !== JSON.stringify(story)) {
      this.previous.unshift({ story: this.story, label: this.label, use: this.use });
      this.previous.length = Math.min(this.previous.length, 6);
    }
    this.story = structuredClone(story);
    this.label = label;
    if (!retainSelection) this.plan = toRequest(this.story);
    this.index = 0;
    this.panel = 'edit';
    this.review = undefined;
    this.reviewed = [];
    this.use = use;
  }
  restore(i: number) {
    const [record] = this.previous.splice(i, 1);
    if (record) this.replace(record.story, record.label, record.use);
  }
  invalidate() {
    this.review = undefined;
    this.reviewed = [];
  }
  closeModels() {
    this.author.key = '';
    this.critic.key = '';
    this.rewriter.key = '';
  }
}
