import { reader, notices } from 'virtual:citemotion-reader';
import css from './reader.css?inline';
import { esc, tr, repo } from './ui.ts';
import { library } from '../core/catalog.ts';
import type { Story } from '../core/story.ts';
import type { Film } from './pack.ts';

export type PortableData = {
  story: Story;
  voice?: string;
  ai: boolean;
  clips: [string, string][];
  curated: boolean;
};
async function dataURL(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const fr = new FileReader();
    fr.onerror = () => reject(fr.error);
    fr.onload = () => resolve(fr.result as string);
    fr.readAsDataURL(blob);
  });
}
export async function portable({ story, track, clips }: Film, signal: AbortSignal) {
  const data: PortableData = {
    story,
    ai: track?.ai ?? false,
    voice: track ? await dataURL(track.blob) : undefined,
    clips: [],
    curated: library.some((row) => JSON.stringify(row[story.lang]) === JSON.stringify(story)),
  };
  for (const [k, v] of clips) {
    signal.throwIfAborted();
    data.clips.push([k, await dataURL(v)]);
  }
  const json = JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
  // The only executable text is a fixed build artifact, independent of the PDF, model and annotations.
  const js = reader.replace(/\r\n?/g, '\n').replace(/<\/script/gi, '<\\/script');
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(js));
  const hash = btoa(String.fromCharCode(...new Uint8Array(bytes)));
  const policy = `default-src 'none'; base-uri 'none'; form-action 'none'; script-src 'sha256-${hash}'; style-src 'unsafe-inline'; img-src blob: data:; media-src data: blob:; connect-src 'none'`;
  return new Blob(
    [
      `<!doctype html>
<html lang="${story.lang}"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="referrer" content="no-referrer"><title>${esc(story.title)} · CiteMotion</title><style>${css}</style></head>
<body>
<header><a href="${repo}" target="_blank" rel="noreferrer noopener"><svg width="32" height="32" viewBox="0 0 36 36" aria-hidden="true"><rect fill="#16261f" width="36" height="36"/><path fill="#c4ee77" d="M12 8L28 18L12 28Z"/></svg>CiteMotion</a><span id="brand"></span></header>
<p id="loading">${tr('Opening offline film…', '正在打开离线短片…')}</p><noscript>Enable JavaScript to play. 请启用 JavaScript 播放。</noscript>
<main hidden><div id="screen" class="player-host"></div><section id="article">
<div id="meta"></div><h1></h1><div id="lab" class="lab"></div>
<div id="source"></div><div id="citation"></div>
<h2 id="chapter-label"></h2><div class="chapters" id="chapters"></div></section></main>
<footer><details><summary>${tr('About this player', '关于播放器')}</summary><pre>${esc(notices)}</pre></details></footer>
<dialog id="modal"></dialog><div id="toast" hidden role="status"></div>
<script type="application/json" id="film-data">${json}</script><script>${js}</script></body></html>`,
    ],
    { type: 'text/html;charset=utf-8' },
  );
}
