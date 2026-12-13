import './styles.css';
import { el, tr, setLang, lang, icon, on, repo, dialog } from './ui.ts';
import { clearTextCache } from '../renderer/paint.ts';
import type { Story } from '../core/story.ts';
import { rotation as library, loadShelf } from './shelf.ts';
import { mountWatch, mountLibrary } from './watch.ts';
import { discover, local } from './api.ts';
import { mountStudio } from './studio.ts';
import type { Player } from './player.ts';

type Mode = 'watch' | 'library' | 'studio';
const app = el('#app'),
  nav = el('#nav');
let mode: Mode = 'watch',
  current = 'social';
let player: Player | undefined;
let dispose: (() => void) | undefined;
let muted = false,
  speed = 1;
function fromURL() {
  const query = new URL(location.href).searchParams;
  mode =
    query.get('view') === 'studio' ? 'studio' : query.get('view') === 'library' ? 'library' : 'watch';
  const requested = query.get('story');
  current =
    library.find((x) => (x.mine ? x.id === history.state?.mine : x.id === requested))?.id ?? 'social';
  const l = query.get('lang');
  if (l === 'en' || l === 'zh') setLang(l);
}
function writeLink(replace = false) {
  const u = new URL(location.href);
  u.hash = '';
  u.search = '';
  u.searchParams.set('lang', lang);
  if (mode !== 'watch') u.searchParams.set('view', mode);
  const mine = current.startsWith('local-');
  if (mode !== 'library' && !mine) u.searchParams.set('story', current);
  const state = mine ? { mine: current } : null;
  if (replace) history.replaceState(state, '', u);
  else history.pushState(state, '', u);
}
function go(next: Mode, id = current, play = false, draft?: Story, exporting = false) {
  const replace = mode === 'watch' && next === 'watch';
  mode = next;
  current = id;
  writeLink(replace);
  render(play, draft, exporting);
}
const hooks = {
  open: (id: string, play = false) => go('watch', id, play),
  edit: (story: Story, exporting: boolean) => go('studio', current, false, story, exporting),
  browse: () => go('library'),
};
function header() {
  const labels = [
    ['watch', tr('Watch', '刷论文')],
    ['library', tr('Library', '片库')],
    ['studio', tr('Studio', '工作台')],
  ];
  nav.innerHTML = `<div class="navbar"><button class="brand" data-nav="watch"><img src="./mark.svg" alt="" width="36" height="36" />CiteMotion${lang === 'zh' ? '<small>帧读</small>' : ''}</button>
 <nav>${labels.map(([m, label]) => `<button data-nav="${m}" aria-current="${mode === m ? 'page' : 'false'}">${icon(m === 'studio' ? 'sliders' : m === 'library' ? 'grid' : 'video', 17)}${label}</button>`).join('')}</nav>
 <div class="nav-actions"><button class="language" data-lang aria-label="${tr('Switch to Chinese', '切换成英文')}">${icon('globe', 16)}${tr('中文', 'EN')}</button>
 <a target="_blank" href="${repo}" rel="noreferrer noopener" class="github" aria-label="GitHub">${icon('star', 17)}<span>GitHub</span></a>
 ${mode === 'studio' ? `<span class="service">${icon('lock', 14)} ${local ? tr('Local', '本机') : tr('In browser', '浏览器版')}</span>` : `<button class="dark create" data-nav="studio">${icon('plus', 18)}<span>${tr('Create', '制作短片')}</span></button>`}</div></div>`;
  on(nav, '[data-nav]', (n) => {
    const to = n.dataset.nav as Mode;
    if (mode !== to) go(to);
    else window.scrollTo({ top: 0, behavior: 'smooth' });
  });
  on(nav, '[data-lang]', () => {
    setLang(lang === 'zh' ? 'en' : 'zh');
    writeLink(true);
    render();
  });
}
function render(play = false, draft?: Story, exporting = false, demo?: string | null) {
  if (player) {
    muted = player.muted;
    speed = player.speed;
    player.close();
    player = undefined;
  }
  dispose?.();
  dispose = undefined;
  if (dialog().open) dialog().close();
  header();
  app.innerHTML = '';
  document.body.dataset.page = mode;
  const selected = library.find((x) => x.id === current) ?? library[0];
  current = selected.id;
  document.title =
    (mode === 'watch'
      ? selected[lang].title
      : mode === 'library'
        ? tr('Library', '片库')
        : tr('Studio', '工作台')) + ' · CiteMotion';
  if (mode === 'watch') player = mountWatch(app, current, hooks, play, muted, speed);
  else if (mode === 'library') mountLibrary(app, hooks);
  else {
    const result = mountStudio(app, {
      sample: selected[lang],
      draft,
      exporting,
      galleryExample: demo === 'figures',
      compareExample: demo === 'compare',
      assets: selected.mine,
      watch: (id) => go('watch', id),
    });
    player = result.player;
    dispose = result.close;
  }
  window.scrollTo({ top: 0, behavior: 'instant' });
}
document.addEventListener('keydown', (ev) => {
  if (
    ev.metaKey ||
    ev.ctrlKey ||
    ev.altKey ||
    dialog().open ||
    !player ||
    (ev.target as HTMLElement)?.closest('input,textarea,select,[contenteditable="true"]')
  )
    return;
  if (ev.key === 'Escape') document.querySelector('.immersive')?.classList.remove('immersive');
  if (mode !== 'watch') return;
  if (ev.code === 'Space' && !(ev.target as HTMLElement)?.closest('button,a')) {
    ev.preventDefault();
    player.toggle();
  }
  if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') {
    ev.preventDefault();
    const delta = ev.key === 'ArrowUp' ? -1 : 1;
    const i = library.findIndex((x) => x.id === current);
    go('watch', library[(i + delta + library.length) % library.length].id, player.playing);
  }
  if (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') {
    ev.preventDefault();
    player.seek(player.time + (ev.key === 'ArrowLeft' ? -3 : 3));
  }
  if (ev.key.toLowerCase() === 'm') player.setMuted(!player.muted);
});
window.addEventListener('popstate', () => {
  fromURL();
  render();
});
await Promise.all([
  discover().then(loadShelf),
  document.fonts.load('700 24px Manrope').catch(() => {}),
  document.fonts.load('500 18px "IBM Plex Mono"').catch(() => {}),
]);
clearTextCache();
fromURL();
// Only the bundled, original document can be opened from a link. Never
// accept a document URL or initiate a provider call through query parameters.
const demo = new URL(location.href).searchParams.get('sample');
writeLink(true);
render(false, undefined, false, demo);
