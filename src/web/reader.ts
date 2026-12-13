/** Standalone entry. This module is bundled into the downloaded file and has no network client. */
import { parseStory, pageLink, evidenceOf } from '../core/story.ts';
import { clock, sceneStart } from '../core/time.ts';
import { Player } from './player.ts';
import { tryIt } from './lab.ts';
import { el, esc, tr, setLang, outside, on, icon } from './ui.ts';
import { unpack } from './pack.ts';
import type { PortableData } from './portable.ts';

async function read() {
  const body = JSON.parse(el('#film-data').textContent ?? '') as PortableData;
  const story = parseStory(body.story);
  setLang(story.lang);
  const images = await unpack({
    story,
    clips: body.clips.map(([key, image]) => {
      const data = image.split(',')[1];
      const bytes = Uint8Array.from(atob(data), (ch) => ch.charCodeAt(0));
      return [key, new Blob([bytes], { type: 'image/png' })];
    }),
  });
  const { paper, scenes } = story;
  const lab = el('#lab'),
    source = el('#source');
  el('#brand').textContent = tr('Interactive paper', '互动论文短片');
  el('#meta').textContent = [
    story.shortName,
    paper.venue,
    body.voice
      ? body.ai
        ? tr('AI voice', 'AI 配音')
        : tr('Imported audio', '自定义音轨')
      : tr('Captions only', '仅字幕'),
  ]
    .filter(Boolean)
    .join('  ·  ');
  el('h1').textContent = story.title;
  el('#citation').textContent = [paper.title, paper.authors].filter(Boolean).join(' · ');
  el('#chapter-label').textContent = tr('Chapters', '分镜');
  el('#chapters').innerHTML = scenes
    .map(
      (s, i) =>
        `<button data-scene="${i}"><small>${clock(sceneStart(story, i))}</small><span>${esc(s.title)}</span>${icon('play', 14)}</button>`,
    )
    .join('');
  let player: Player;
  function showLab(i: number) {
    lab.oninput = null;
    tryIt(lab, story, i, player, body.curated);
  }
  function show(i: number) {
    if (!player) return;
    showLab(i);
    const e = evidenceOf(story, scenes[i]);
    const url = pageLink(paper, e.page);
    const heading =
      e.kind === 'note' ? tr('Reading note', '读文笔记') : tr('Source excerpt', '原文摘录');
    const page = tr('Open p. ' + e.page, '原文第 ' + e.page + ' 页');
    source.innerHTML = `<div class="refline"><span>${esc(e.label)} · ${heading}</span>${url ? outside(url, page) : paper.sha256 ? 'PDF · ' + e.page : ''}</div>
    <p>${esc(e.text)}</p>`;
    on(source, 'a', () => player.pause());
    document
      .querySelectorAll<HTMLElement>('[data-scene]')
      .forEach((btn) => btn.classList.toggle('active', +btn.dataset.scene! === i));
  }
  player = new Player(
    el('#screen'),
    story,
    body.voice,
    { scene: show, resume: () => showLab(player.index) },
    true,
  );
  player.frames = images.frames;
  player.draw();
  show(0);
  on(document, '[data-scene]', (btn) => {
    player.goto(+btn.dataset.scene!);
    player.play();
  });
  document.addEventListener('keydown', (event) => {
    if (
      event.altKey ||
      event.metaKey ||
      event.ctrlKey ||
      (event.target as HTMLElement)?.closest('button,a,input,summary')
    )
      return;
    if (event.code === 'Space') {
      event.preventDefault();
      player.toggle();
    }
    if (['ArrowLeft', 'ArrowRight'].includes(event.key)) {
      event.preventDefault();
      player.seek(player.time + (event.key === 'ArrowLeft' ? -3 : 3));
    }
    if (event.key === 'Escape') document.querySelector('.immersive')?.classList.remove('immersive');
  });
  el('main').hidden = false;
  el('#loading').hidden = true;
}
void read().catch(() => {
  el('#loading').textContent = tr(
    'This file is incomplete or invalid. Export the film again.',
    '文件不完整或格式有误，请重新导出。',
  );
});
