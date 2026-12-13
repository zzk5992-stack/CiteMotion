import { el, esc, tr, icon, on, repo, outside, lang } from './ui.ts';
import { library } from '../core/catalog.ts';
import type { Assets } from './pack.ts';
import { audit } from '../core/grounding.ts';
import { sceneStart, clock, duration } from '../core/time.ts';
import { type Story } from '../core/story.ts';
import { artName } from '../core/visuals.ts';
import { clearTextCache } from '../renderer/paint.ts';
import { reviewPanel, sources, type Context } from './drafting.ts';
import { editPanel, revisions } from './editor.ts';
import { sharing, saveStory } from './share.ts';
import { Workspace, type Panel } from './session.ts';
import { Jobs } from './jobs.ts';
import { Player } from './player.ts';
import { fieldExample } from '../core/field.ts';
import { compareShots } from './selection.ts';

let memory: Workspace | undefined;
export function mountStudio(
  host: HTMLElement,
  init: {
    sample: Story;
    draft?: Story;
    exporting?: boolean;
    galleryExample?: boolean;
    compareExample?: boolean;
    assets?: Assets;
    watch: (id: string) => void;
  },
) {
  const label = init.assets ? tr('My film', '我的短片') : tr('Curated sample', '选编样片');
  const sample = structuredClone(init.draft ?? init.sample);
  if (init.compareExample) {
    const { whole, separate } = fieldExample(lang);
    memory = new Workspace(whole, tr('Whole draft', '整片起稿'));
    memory.previous.push({ story: separate, label: tr('Written separately', '逐镜重写') });
  } else if (!memory || init.draft) {
    if (!memory) memory = new Workspace(sample, label);
    else memory.replace(sample, label);
    memory.loadAssets(init.assets);
  } else if (
    memory.previous.length === 0 &&
    memory.story.paper.arxiv === sample.paper.arxiv &&
    memory.story.lang !== lang &&
    !init.assets &&
    !memory.recording() &&
    library.some((x) => JSON.stringify(x[memory!.story.lang]) === JSON.stringify(memory!.story)) &&
    !memory.use
  )
    memory = new Workspace(sample, label);
  const ws = memory;
  if (init.exporting) ws.panel = 'export';
  const jobs = new Jobs();
  host.className = 'studio';
  host.innerHTML = `<div class="studio-head"><div><h1>${tr('Video studio', '短片工作台')}</h1><p>${tr('Choose the evidence, edit the script and check every scene.', '选好原文，编辑讲解，逐镜核对。')}</p></div><div class="row">
 <button class="bordered" data-history>${icon('layers', 16)} ${tr('Compare', '对比')} <span></span></button>
 <button class="bordered" data-json>${icon('download', 16)} ${tr('Save project', '保存项目')}</button>
 <button class="dark" data-output>${icon('video', 17)} ${tr('Export', '导出')}</button></div></div>
 <div class="workspace">
 <section id="sources" class="pane"></section>
 <section class="stage">
  <div class="stage-label row-between"><h2>${tr('Preview', '预览')}</h2><span class="mono"></span></div>
  <div class="player-host" id="edit-player"></div>
  <div class="scene-rail"></div>
  <p class="draft-meta"></p>
 </section>
 <section class="pane right-pane"><div class="tools"><button data-panel="edit">${icon('pen', 16)} ${tr('Edit', '编辑')}</button>
 <button data-panel="review">${icon('check', 16)} ${tr('Check', '核对')}<span class="badge"></span></button>
 <button data-panel="export">${icon('download', 16)} ${tr('Export', '导出')}</button></div>
 <div class="content"></div></section></div>
 <footer>${icon('lock', 14)} <span>${tr('This tab keeps your edits in memory. Save a project before closing.', '编辑内容只保存在当前标签的内存中。关闭前请保存项目。')}</span>${outside(repo + '/blob/main/docs/guide.md', tr('Guide', '使用指南'))}</footer>`;
  const preview = el('#edit-player', host),
    rail = el('.scene-rail', host),
    source = el('#sources', host),
    side = el('.content', host),
    right = el('.right-pane', host);
  let busy = false,
    player: Player;
  const select = (index: number) => {
    rail
      .querySelectorAll<HTMLElement>('button')
      .forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.idx) === index)));
  };
  const mobileTo = (node: HTMLElement) => {
    if (matchMedia('(max-width: 900px)').matches)
      node.scrollIntoView({ block: 'start', behavior: 'smooth' });
  };
  const summary = () => {
    const story = ws.story;
    const count = story.scenes.length;
    const total = audit(story);
    const blocked = total.filter((x) => x.level === 'block');
    const badge = el('.badge', host);
    badge.hidden = !total.length;
    badge.textContent = String(total.length);
    badge.classList.toggle('stop', !!blocked.length);
    el('.stage-label .mono', host).textContent =
      `${count} ${tr('shots', '个镜头')} · ${clock(duration(story))}`;
    el('.draft-meta', host).textContent =
      ws.label + ' · ' + (ws.audioURL() ? tr('With audio', '有配音') : tr('Captions only', '仅字幕'));
    rail.innerHTML = story.scenes
      .map(
        (s, i) =>
          `<button data-idx="${i}" title="${esc(s.title)} · ${esc(artName(s.art.kind, lang))}" aria-label="${esc(s.title)}" class="${blocked.some((x) => x.scene === i) ? 'invalid' : ''}"><b>${i + 1}</b><span>${Number(s.seconds.toFixed(1))}s</span></button>`,
      )
      .join('');
    on(rail, 'button', (n) => go(Number(n.dataset.idx)));
    select(ws.index);
    el<HTMLButtonElement>('[data-history]', host).disabled = !ws.previous.length;
    el('[data-history] span', host).textContent = ws.previous.length
      ? '(' + ws.previous.length + ')'
      : '';
  };
  const refresh = () => {
    busy = true;
    player.load(
      ws.story,
      ws.audioURL(),
      sceneStart(ws.story, ws.index) + Math.min(1.8, ws.story.scenes[ws.index].seconds * 0.4),
    );
    busy = false;
    summary();
  };
  const aside = () => {
    right
      .querySelectorAll<HTMLElement>('[data-panel]')
      .forEach((t) => t.setAttribute('aria-pressed', String(ws.panel === t.dataset.panel)));
    if (ws.panel === 'edit') editPanel(side, ctx, player, refresh);
    else if (ws.panel === 'review') reviewPanel(side, ctx);
    else sharing(side, ctx);
  };
  function go(i: number) {
    if (!ws.story.scenes[i]) return;
    ws.index = i;
    ws.panel = 'edit';
    busy = true;
    player.pause();
    player.goto(i);
    busy = false;
    select(i);
    aside();
    right.scrollTop = 0;
  }
  function show() {
    busy = true;
    ws.index = Math.min(ws.index, ws.story.scenes.length - 1);
    clearTextCache();
    player.load(ws.story, ws.audioURL(), sceneStart(ws.story, ws.index));
    busy = false;
    summary();
    sources(source, ctx);
    aside();
    right.scrollTop = 0;
    mobileTo(ws.panel === 'export' ? right : preview);
  }
  const ctx: Context = { ws, jobs, show, go, aside, watch: init.watch, stop: () => player.pause() };
  player = new Player(preview, ws.story, ws.audioURL(), {
    scene: (i) => {
      if (!player || busy || ws.index === i) return;
      ws.index = i;
      select(i);
      if (ws.panel === 'edit') aside();
    },
  });
  on(host, '[data-output],[data-panel]', (b) => {
    ws.panel = (b.dataset.panel as Panel) ?? 'export';
    player.pause();
    aside();
    right.scrollTop = 0;
    mobileTo(right);
  });
  on(host, '[data-json]', () => saveStory(ws.story, true));
  on(host, '[data-history]', () => revisions(ctx));
  player.frames = ws.frames;
  player.draw();
  if (ws.index) player.goto(ws.index);
  sources(source, ctx, init.galleryExample);
  summary();
  aside();
  if (init.compareExample) compareShots(ctx, 0, true);
  if (init.exporting) requestAnimationFrame(() => mobileTo(right));
  return {
    player,
    close: () => {
      jobs.cancel();
      ws.closeModels();
    },
  };
}
