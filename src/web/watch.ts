import { lang, tr, el, icon, esc, on, ico, outside, copy, toast, modal } from './ui.ts';
import { sampleTrack } from '../core/catalog.ts';
import { rotation as library, removeFilm, type Reel } from './shelf.ts';
import type { Frames } from '../core/figures.ts';
import { failure } from './jobs.ts';
import { sceneStart, clock, duration } from '../core/time.ts';
import { pageLink, evidenceOf, type Story } from '../core/story.ts';
import { paintFrame } from '../renderer/frame.ts';
import { Player } from './player.ts';
import { tryIt } from './lab.ts';

export type WatchHooks = {
  open: (id: string, play?: boolean) => void;
  edit: (story: Story, exporting: boolean) => void;
  browse: () => void;
};
const saved = new Set<string>();
try {
  const ids = JSON.parse(localStorage.getItem('cm-stars') ?? '[]');
  if (Array.isArray(ids))
    for (const key of ids) {
      if (library.some((entry) => entry.id === key)) saved.add(key);
    }
} catch {
  /* Optional bookmark storage can be disabled. */
}
function filmInfo(row: Reel) {
  return row.mine
    ? row.mine.kept
      ? tr('On device', '本机短片')
      : tr('This tab', '本页短片')
    : esc(row[lang].paper.venue);
}
function saveButton(id: string) {
  if (id.startsWith('local-')) return '';
  const active = saved.has(id);
  return `<button class="ico save ${active ? 'saved' : ''}" title="${tr('Save to library', '收藏到片库')}" aria-label="${tr('Save to library', '收藏到片库')}" aria-pressed="${active}" data-save="${id}">${icon('save', 18, active)}</button>`;
}
function bindSaves(host: HTMLElement, change?: () => void) {
  on(host, '[data-save]', (button) => {
    const id = button.dataset.save!;
    saved.has(id) ? saved.delete(id) : saved.add(id);
    try {
      localStorage.setItem('cm-stars', JSON.stringify([...saved]));
    } catch {
      toast(tr('Saved for this tab only.', '收藏仅在当前标签有效。'));
    }
    button.setAttribute('aria-pressed', String(saved.has(id)));
    button.classList.toggle('saved', saved.has(id));
    button.innerHTML = icon('save', 18, saved.has(id));
    change?.();
  });
}
export function thumbnail(canvas: HTMLCanvasElement, s: Story, size = 250, frames?: Frames) {
  const image = document.createElement('canvas');
  image.width = 720;
  image.height = 1280;
  const isNoise = s.scenes[0].art.kind === 'noise';
  const isMap = s.scenes[0].art.kind === 'obstacles';
  paintFrame(image.getContext('2d')!, s, s.scenes[0].seconds * (isNoise ? 0.08 : isMap ? 0.29 : 0.8), {
    frames,
  });
  const ctx = canvas.getContext('2d')!;
  canvas.width = size;
  canvas.height = Math.round(size * 0.875);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, 0, 300, 720, 620, 0, 0, canvas.width, canvas.height);
}
function thumbs(host: HTMLElement, large = false) {
  host
    .querySelectorAll<HTMLCanvasElement>('[data-thumb]')
    .forEach((c) =>
      thumbnail(
        c,
        library[Number(c.dataset.thumb)][lang],
        large ? 660 : 212,
        library[Number(c.dataset.thumb)].mine?.frames,
      ),
    );
}
let auto = true;
let section: 'source' | 'chapters' = 'source';
export function mountWatch(
  host: HTMLElement,
  id: string,
  hooks: WatchHooks,
  playing: boolean,
  muted: boolean,
  speed: number,
) {
  const index = Math.max(
    0,
    library.findIndex((item) => item.id === id),
  );
  const item = library[index],
    story = item[lang],
    paper = story.paper;
  const next = (index + 1) % library.length;
  const move = (delta: number, play: boolean) =>
    hooks.open(library[(index + delta + library.length) % library.length].id, play);
  host.className = 'watch';
  host.innerHTML = `<aside class="rail">
  <div class="rail-head"><span>${tr('In rotation', '播放队列')}</span><span class="mono">${String(library.length).padStart(2, '0')}</span></div>
  <div class="queue">${library.map((row, i) => `<button data-story="${row.id}" class="queue-item ${index === i ? 'now' : ''}" aria-current="${i === index}"><canvas data-thumb="${i}" aria-hidden="true"></canvas><span><strong>${esc(row[lang].shortName)}</strong><small>${clock(duration(row[lang]))} · ${filmInfo(row)}</small></span>${index === i ? icon('chart', 17) : ''}</button>`).join('')}</div>
  <button data-action="library" class="all link">${icon('grid', 16)} ${tr('Browse library', '浏览片库')} ${icon('arrow', 16)}</button>
  </aside>
  <section class="theater" aria-label="${tr('Watch', '播放')}">
   <div id="watch-player" class="player-host"></div>
   <div class="reel-nav">${ico('previous', 'up', tr('Previous film', '上一条'), 21)}${ico('next', 'down', tr('Next film', '下一条'), 21)}</div>
   <div class="touch-hint"><span>${icon('up', 14)}${tr('Swipe for the next paper', '上滑看下一篇')}</span><button data-jump="lab">${icon('cursor', 16)} ${tr('Try it', '互动')}</button><button data-jump="source">${icon('book', 16)} ${tr('Source', '依据')}</button></div>
  </section>
  <section class="details">
   <div class="detail-top"><div class="paper-id">${esc(story.shortName)}<span></span>${filmInfo(item)}</div><div class="row">${saveButton(id)}${item.mine ? ico('export', 'download', tr('Export this film', '导出这条短片')) : ico('share', 'share', tr('Copy film link', '复制短片链接'))}</div></div>
   <h1>${esc(story.title)}</h1>
   <div class="credits">${paper.authors ? esc(paper.authors) + '<span>·</span>' : ''}${item.mine ? tr('My film', '我的短片') + ' · ' + (item.mine.track ? (item.mine.track.ai ? tr('AI voice', 'AI 配音') : tr('Custom audio', '自定义音轨')) : sampleTrack(story) ? tr('AI voice', 'AI 配音') : tr('Captions', '字幕版')) : tr('Curated · AI voice', '编辑选编 · AI 配音')}</div>
   <div class="lab-slot"><div class="lab" id="lab"></div></div><button class="lab-open soft" data-jump="lab">${icon('cursor')} ${tr('Try the interactive diagram', '打开互动演示')} ${icon('arrow', 16)}</button>
   <div class="detail-tab"><button data-tab="source">${icon('book', 16)} ${tr('Source', '依据')}</button><button data-tab="chapters">${icon('layers', 16)} ${tr('Chapters', '分镜')}</button><span class="grow"></span><span class="scene-count mono"></span></div>
   <div id="evidence"></div>
   <div class="detail-action"><button class="bordered" data-action="remix">${icon('pen', 16)} ${tr('Remix', '改编')}</button><button class="bordered" data-action="export">${icon('download', 16)} ${tr('Export', '导出')}</button><span class="grow"></span><label class="autoplay">${tr('Autoplay', '连播')} <input type="checkbox" ${auto ? 'checked' : ''}></label></div>
   <button class="up-next" data-story="${library[next].id}"><small>${tr('UP NEXT', '下一篇')}</small><strong>${esc(library[next][lang].shortName)}</strong>${icon('arrow', 16)}</button>
  </section>`;
  let player: Player;
  const lab = el('#lab', host),
    evidence = el('#evidence', host);
  const showEvidence = (i: number) => {
    host
      .querySelectorAll<HTMLElement>('[data-tab]')
      .forEach((n) => n.setAttribute('aria-pressed', String(n.dataset.tab === section)));
    const s = story.scenes[i],
      e = evidenceOf(story, s);
    el('.scene-count', host).textContent =
      String(i + 1).padStart(2, '0') + ' / ' + String(story.scenes.length).padStart(2, '0');
    if (section === 'source') {
      const url = pageLink(story.paper, e.page);
      const title = icon('page', 15) + '<span>' + esc(paper.title) + '</span>';
      evidence.innerHTML = `<div class="refline"><span>${esc(e.label)} · ${e.kind === 'note' ? tr('Reading note', '读文笔记') : tr('Excerpt', '摘录')}</span>${url ? outside(url, tr('Open p. ' + e.page, '原文第 ' + e.page + ' 页')) : paper.sha256 ? tr('PDF p. ' + e.page, '原文第 ' + e.page + ' 页') : ''}</div>
   <p>${esc(e.text)}</p>${url ? `<a class="paper-link" target="_blank" rel="noopener noreferrer" href="${esc(url)}" title="${esc(paper.title)}">${title}</a>` : `<div class="paper-link">${title}</div>`}`;
      on(evidence, 'a', () => player.pause());
    } else {
      evidence.innerHTML = `<div class="chapters">${story.scenes.map((scene, j) => `<button data-scene="${j}" class="${j === i ? 'active' : ''}"><small>${clock(sceneStart(story, j))}</small><span>${esc(scene.title)}</span>${icon(j === i ? 'chart' : 'play', 14)}</button>`).join('')}</div>`;
      on(evidence, '[data-scene]', (n) => {
        player.goto(+n.dataset.scene!);
        player.play();
      });
    }
  };
  const showLab = (i: number) => {
    lab.oninput = null;
    tryIt(lab, story, i, player, !item.mine);
    host.querySelectorAll<HTMLElement>('[data-jump=lab]').forEach((n) => (n.hidden = lab.hidden));
  };
  const show = (i: number) => {
    if (player) {
      showLab(i);
      showEvidence(i);
    }
  };
  player = new Player(
    el('#watch-player', host),
    story,
    item.mine?.url ?? sampleTrack(story),
    {
      scene: show,
      move,
      resume: () => showLab(player.index),
      end: () => {
        if (auto && index < library.length - 1) {
          move(1, true);
          return true;
        }
        return false;
      },
    },
    true,
  );
  if (item.mine) {
    player.frames = item.mine.frames;
    player.draw();
  }
  player.setMuted(muted);
  const queue = el('.queue', host),
    current = el('.queue-item.now', host);
  queue.scrollTop =
    current.offsetTop - queue.offsetTop - (queue.clientHeight - current.offsetHeight) / 2;
  player.setSpeed(speed);
  show(0);
  if (playing) player.play();
  on(host, '[data-story]', (n) => hooks.open(n.dataset.story!, player.playing));
  on(host, '[data-action=previous]', () => move(-1, player.playing));
  on(host, '[data-action=next]', () => move(1, player.playing));
  on(host, '[data-action=library]', hooks.browse);
  on(host, '[data-action=share]', () => void copy(location.href));
  on(host, '[data-action=remix]', () => hooks.edit(structuredClone(story), false));
  on(host, '[data-action=export]', () => hooks.edit(structuredClone(story), true));
  on(host, '[data-tab]', (n) => {
    section = n.dataset.tab === 'chapters' ? 'chapters' : 'source';
    showEvidence(player.index);
  });
  on(host, '[data-jump]', (n) => {
    player.pause();
    const src = n.dataset.jump === 'source';
    if (src) {
      section = 'source';
      showEvidence(player.index);
      el('.detail-tab', host).scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    const d = modal(
      story.scenes[player.index].title,
      '<div class="zoom"><canvas width="720" height="622"></canvas></div><div class="zoom-box"></div>',
    );
    const zoom = el<HTMLCanvasElement>('canvas', d).getContext('2d')!;
    const original = el<HTMLCanvasElement>('#watch-player canvas', host);
    const repaint = () => zoom.drawImage(original, 0, 296, 720, 622, 0, 0, 720, 622);
    const update = () => {
      requestAnimationFrame(repaint);
    };
    el('.zoom-box', d).append(lab);
    repaint();
    lab.addEventListener('click', update);
    lab.addEventListener('input', update);
    const slot = el('.lab-slot', host);
    d.addEventListener(
      'close',
      () => {
        lab.removeEventListener('click', update);
        lab.removeEventListener('input', update);
        slot.append(lab);
      },
      { once: true },
    );
  });
  el<HTMLInputElement>('.autoplay input', host).onchange = (ev) => {
    auto = (ev.currentTarget as HTMLInputElement).checked;
  };
  bindSaves(host);
  thumbs(host);
  return player;
}

let filter = 'all';
export function mountLibrary(host: HTMLElement, hooks: WatchHooks) {
  host.className = 'library';
  host.innerHTML = `<div class="shelf-head"><div><div class="overline">CITEMOTION / ${tr('COLLECTION', '合辑')}</div>
 <h1>${tr('Research shorts', '科研短片库')}</h1></div>
 <label class="search">${icon('search', 20)}<input type="search" placeholder="${tr('Find a paper, topic or author', '搜索论文、主题或作者')}" aria-label="${tr('Search papers', '搜索论文')}"></label></div>
 <div class="filter"><button data-filter="all">${tr('All films', '全部短片')}</button><button data-filter="saved">${icon('save', 15)} ${tr('Saved', '我的收藏')}</button><button data-filter="mine">${icon('video', 15)} ${tr('My films', '我的短片')}</button><span class="grow"></span><span class="muted">${tr('Six bilingual originals · AI voice', '六部双语选编 · 合成配音')}</span></div><div id="shelf"></div>`;
  const input = el<HTMLInputElement>('input', host),
    shelf = el('#shelf', host);
  const render = () => {
    host
      .querySelectorAll<HTMLElement>('[data-filter]')
      .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.filter === filter)));
    const word = input.value.trim().toLowerCase();
    shelf.innerHTML = library
      .map((row, index) => {
        const s = row[lang],
          p = s.paper;
        if ((filter === 'saved' && !saved.has(row.id)) || (filter === 'mine' && !row.mine)) return '';
        if (
          ![
            p.title,
            p.authors,
            p.venue,
            p.arxiv,
            s.shortName,
            row.en.title,
            row.zh.title,
            ...s.scenes.map((x) => x.narration),
          ]
            .join(' ')
            .toLowerCase()
            .includes(word)
        )
          return '';
        return `<article class="movie-card"><button data-story="${row.id}"><div class="art"><canvas data-thumb="${index}"></canvas><span>${icon('play', 14)} ${clock(duration(s))}</span></div>
   <div class="kicker">${esc(s.shortName)} · ${filmInfo(row)}</div><h2>${esc(s.title)}</h2></button>${row.mine ? `<button class="ico save" data-remove="${row.id}" title="${tr('Remove from library', '移出片库')}" aria-label="${tr('Remove from library', '移出片库')}">${icon('close', 17)}</button>` : saveButton(row.id)}</article>`;
      })
      .join('');
    if (!shelf.childElementCount)
      shelf.innerHTML = `<p class="empty">${filter === 'mine' && !library.some((x) => x.mine) ? tr('In Studio, open Export and choose Add to my library.', '在工作台中打开「导出」，点击「加入我的片库」。') : filter === 'saved' && !saved.size ? tr('Bookmark a film to keep it here on this device.', '点短片的书签按钮，即可在此设备上收藏。') : tr('No films found. Try a different keyword.', '暂无匹配，换一个关键词试试。')}</p>`;
    on(shelf, '[data-story]', (b) => hooks.open(b.dataset.story!, false));
    on(shelf, '[data-remove]', (b) => {
      const row = library.find((x) => x.id === b.dataset.remove);
      if (!row?.mine) return;
      const d = modal(
        tr('Remove from your library?', '从片库移除？'),
        `
       <p>${esc(row[lang].title)}</p>
       <p class="hint">${tr('Removes this copy, including its audio and figures. The open Studio project and downloaded files are unchanged.', '移除此副本及其配音和图像，工作台中的项目和已下载的文件保持原样。')}</p>
       <div class="modal-actions"><button class="bordered" data-cancel>${tr('Cancel', '取消')}</button><button class="dark" data-confirm-remove>${tr('Remove', '确认移除')}</button></div>`,
      );
      on(d, '[data-cancel]', () => d.close());
      on(d, '[data-confirm-remove]', async (button) => {
        button.setAttribute('disabled', '');
        try {
          await removeFilm(row.id);
          d.close();
          render();
        } catch (e) {
          failure(e);
        }
      });
    });
    bindSaves(shelf, render);
    thumbs(shelf, true);
  };
  on(host, '[data-filter]', (b) => {
    filter = b.dataset.filter ?? 'all';
    render();
  });
  input.oninput = render;
  render();
  return render;
}
