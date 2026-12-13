import type { Language } from '../core/story.ts';
export const repo = 'https://github.com/zzk5992-stack/CiteMotion';
const requested = new URL(location.href).searchParams.get('lang');
export let lang: Language =
  requested === 'zh' || (requested !== 'en' && navigator.language.startsWith('zh')) ? 'zh' : 'en';
export function setLang(next: Language) {
  lang = next;
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
}
setLang(lang);
export const tr = (en: string, zh: string) => (lang === 'zh' ? zh : en);
export const esc = (value: unknown) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '"': '&quot;', "'": '&#39;', '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!,
  );
export function el<T extends HTMLElement = HTMLElement>(
  selector: string,
  parent: ParentNode = document,
) {
  const node = parent.querySelector<T>(selector);
  if (!node) throw new Error('Missing ' + selector);
  return node;
}
export function on<T extends HTMLElement = HTMLElement>(
  parent: ParentNode,
  selector: string,
  action: (node: T, ev: MouseEvent) => void,
) {
  parent.querySelectorAll<T>(selector).forEach((node) => (node.onclick = (e) => action(node, e)));
}
export function option(value: string, label: string, chosen: string) {
  return `<option value="${esc(value)}" ${value === chosen ? 'selected' : ''}>${esc(label)}</option>`;
}
export function tag(name: string) {
  return `<span class="tag">${esc(name)}</span>`;
}
export function outside(link: string, text: string, style = 'out') {
  return `<a class="${style}" href="${esc(link)}" target="_blank" rel="noopener noreferrer">${esc(text)} ${icon('arrowUpRight', 15)}</a>`;
}
export const icons = {
  play: 'M7 4l13 8-13 8z',
  pause: 'M7 4h3v16H7zM15 4h3v16h-3z',
  next: 'M6 5l10 7-10 7zM19 5v14',
  back: 'M15 5l-7 7 7 7',
  right: 'M9 5l7 7-7 7',
  up: 'M5 15l7-7 7 7',
  down: 'M5 9l7 7 7-7',
  arrowUpRight: 'M6 18L18 6M7 6h11v11',
  arrow: 'M4 12h16m-7-7 7 7-7 7',
  plus: 'M12 5v14M5 12h14',
  more: 'M4 12h1m6 0h1m6 0h1',
  minus: 'M5 12h14',
  close: 'M5 5l14 14M5 19 19 5',
  done: 'M4 12l5 5L20 6',
  volume: 'M3 9h4l5-4v14l-5-4H3zM16 8q4 4 0 8M19 4q7 8 0 16',
  mute: 'M3 9h4l5-4v14l-5-4H3zM16 9l6 6m0-6-6 6',
  screen: 'M4 9V4h5m6 0h5v5m0 6v5h-5M9 20H4v-5',
  reset: 'M3 10a9 9 0 1 1 1 7M3 4v6h6',
  video: 'M3 5h18v14H3zM10 9l5 3-5 3z',
  grid: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  save: 'M6 4q0-1 1-1h10q1 0 1 1v17l-6-4-6 4z',
  share: 'M5 13v7h14v-7M12 15V3M7 8l5-5 5 5',
  download: 'M4 16v4h16v-4M12 3v12M7 10l5 5 5-5',
  upload: 'M4 16v4h16v-4M12 15V3M7 8l5-5 5 5',
  page: 'M5 3h9l5 5v13H5zM14 3v6h5M8 13h8M8 17h6',
  book: 'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1zm0 0v14',
  layers: 'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
  sliders:
    'M3 6h10m4 0h4M3 18h4m4 0h10M17 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0M11 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
  cursor: 'M4 3l6 18 3-8 8-3zM14 14l6 6',
  search: 'M18 10.5A7.5 7.5 0 1 1 3 10.5a7.5 7.5 0 0 1 15 0M16 16l5 5',
  pen: 'M5 14l11-11 5 5-11 11-6 1zM13 6l5 5',
  check: 'M20 12a8 8 0 1 1-8-8M9 11l3 3 9-10',
  info: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 11v5m0-9v.2',
  link: 'M10 14l4-4M8 16a4 4 0 0 1 0-6l5-5a4.25 4.25 0 1 1 6 6l-2 2M7 11l-2 2a4.25 4.25 0 1 0 6 6l5-5',
  star: 'M12 3l3 6 6 1-4.5 4.5.9 6L12 18l-5.4 2.5.9-6L3 10l6-1z',
  copy: 'M9 9h11v12H9zM5 16H3V3h12v2',
  lock: 'M5 10h14v11H5zM8 9V7a4 4 0 0 1 8 0v2M12 15v2',
  globe: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M3 12h18M12 3q-8 9 0 18 8-9 0-18',
  chart: 'M5 19V9M12 19V5M19 19v-6',
  layers2: 'M5 6h14m-14 6h14M5 18h14',
  headphones: 'M3 15v-3a9 9 0 1 1 18 0v3M3 13h5v7H5q-2 0-2-2zM21 13h-5v7h3q2 0 2-2z',
} as const;
export type Glyph = keyof typeof icons;
export function icon(name: Glyph, size = 18, filled = false) {
  const fill = filled || name === 'play' || name === 'pause';
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" fill="${fill ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="${fill ? '1.25' : '1.9'}" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[name]}"/></svg>`;
}
export function ico(action: string, name: Glyph, label: string, size = 19, filled = false) {
  return `<button class="ico" data-action="${action}" title="${esc(label)}" aria-label="${esc(label)}">${icon(name, size, filled)}</button>`;
}
export const dialog = () => el<HTMLDialogElement>('#modal');
export function modal(title: string, content: string, wide = false) {
  // close events are queued. A previous job must never tear down a newly opened preview.
  const old = dialog(),
    d = document.createElement('dialog');
  if (old.open) old.close();
  d.id = 'modal';
  d.setAttribute('aria-labelledby', 'modal-title');
  old.replaceWith(d);
  d.className = wide ? 'wide' : '';
  d.innerHTML = `<div class="modal-title"><h2 id="modal-title">${esc(title)}</h2>${ico('close-modal', 'close', tr('Close', '关闭'))}</div>${content}`;
  on(d, '[data-action="close-modal"]', () => d.close());
  if (!d.open) d.showModal();
  return d;
}
let timer: number | undefined;
export function toast(message: string, error = false) {
  const item = el('#toast');
  item.hidden = false;
  item.className = error ? 'error' : '';
  item.textContent = message;
  window.clearTimeout(timer);
  timer = window.setTimeout(() => (item.hidden = true), error ? 7000 : 3300);
}
export function message(err: unknown) {
  return err instanceof Error ? err.message : tr('Something went wrong.', '操作失败。');
}
export async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast(tr('Copied', '已复制'));
  } catch {
    const box = modal(
      tr('Copy this text', '复制文本'),
      `<textarea readonly rows="5">${esc(text)}</textarea>`,
    );
    el<HTMLTextAreaElement>('textarea', box).select();
  }
}
export function download(name: string, data: Blob | string, type = 'application/json') {
  const url = URL.createObjectURL(typeof data === 'string' ? new Blob([data], { type }) : data);
  const a = document.createElement('a');
  a.download = name;
  a.href = url;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
