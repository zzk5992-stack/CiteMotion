import { pack } from './pack.ts';
import { saveFilm } from './shelf.ts';
import { speechSettings } from './voice.ts';
import { needsPdf, figurePages } from '../core/figures.ts';
import { selectedOnly, align } from '../core/edit.ts';
import { duration, clock, toSrt, sceneStart } from '../core/time.ts';
import { slug, type Story } from '../core/story.ts';
import { audit, requireGrounded } from '../core/grounding.ts';
import { paintFrame } from '../renderer/frame.ts';
import { tr, el, esc, icon, on, option, download, modal, toast } from './ui.ts';
import { local, speech } from './api.ts';
import { type Context, checks } from './drafting.ts';
import { failure } from './jobs.ts';
import { setup } from './connections.ts';

export function saveStory(story: Story, full = false) {
  const project = full ? story : selectedOnly(story);
  download(slug(story.shortName) + '.story.json', JSON.stringify(project, null, 2) + '\n');
}
const audioExt: Record<string, string> = {
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/aac': 'aac',
  'audio/mp4': 'm4a',
  'audio/mpeg': 'mp3',
  'audio/ogg': 'ogg',
  'audio/webm': 'webm',
  'audio/flac': 'flac',
};
let quality: '540' | '720' | '1080' = '720',
  orientation: 'portrait' | 'landscape' = 'portrait',
  speaker = 0;
export function sharing(box: HTMLElement, ctx: Context) {
  const { ws, jobs } = ctx,
    s = ws.story;
  const base = slug(s.shortName) + '-' + s.lang;
  const track = ws.audioURL(),
    rec = ws.recording();
  const ai = !!track && (!rec || rec.ai);
  const issue = audit(s);
  const missing = needsPdf(s, ws.frames);
  const blocks = issue.filter((x) => x.level === 'block').length + Number(missing);
  box.innerHTML = `<h3>${tr('Narration', '配音')}</h3>
 <div class="audio-line">${icon(track ? 'volume' : 'mute', 18)} <span>${track ? (rec ? (rec.ai ? tr('AI voice', 'AI 配音') : tr('Custom track', '自定义音轨')) : tr('Sample voice', '样片配音')) : tr('Captions only', '仅字幕，无配音')}</span><span class="grow"></span><span class="mono">${clock(duration(s))}</span></div>
 ${local?.voice ? `<div class="row voice-line"><select aria-label="${tr('Voice', '音色')}" name="speaker">${[0, 1, 2].map((i) => option(String(i), 'Kokoro · ' + s.lang.toUpperCase() + ' ' + (i + 1), String(speaker))).join('')}</select><button class="soft" data-tts>${tr('Synthesize', '本机配音')}</button></div>` : ''}
 ${local ? '<button class="bordered tiny" data-speech-api>' + tr('Use a speech API', '使用外部语音接口') + '</button>' : ''}
 <div class="row wrap"><input type="file" accept="audio/*" name="custom-audio" hidden><button data-add-audio class="link">${icon('upload', 15)} ${tr('Import audio', '导入音频')}</button>
 ${track ? `<button data-audio class="link">${icon('download', 15)} ${tr('Download track', '下载音轨')}</button>` : !local?.voice ? `<button class="link" data-setup>${tr('Set up local speech', '配置本地配音')}</button>` : ''}</div>
 <p class="hint">${tr('Imported audio scales scene lengths proportionally. Check the timing before publishing.', '导入的音轨会按原分镜时长比例分配，请在发布前核对节奏。')}</p>
 <div class="rule"></div><button class="soft generate" data-keep ${blocks ? 'disabled' : ''}>${icon('grid', 17)} ${tr('Add to my library', '加入我的片库')}</button>
 <h3>${tr('Video file', '视频文件')}</h3>
 <div class="pair row"><label>${tr('Layout', '画幅')}<select name="layout">${option('portrait', tr('9:16 Vertical', '9:16 竖屏'), orientation)}${option('landscape', tr('16:9 Wide', '16:9 横屏'), orientation)}</select></label>
 <label>${tr('Resolution', '分辨率')}<select name="size">${['540', '720', '1080'].map((q) => option(q, q + 'p', quality)).join('')}</select></label></div>
 ${track ? `<label class="toggle-line"><input type="checkbox" name="withAudio" checked>${tr('Include voice', '包含配音')}</label>` : ''}
 ${checks(s)}
 ${missing ? '<p class="danger">' + tr('Attach the original PDF under Edit.', '请在编辑页关联原始 PDF。') + '</p>' : figurePages(s).length ? '<p class="hint">' + tr('The selected PDF regions will appear in the video. Confirm permission before sharing.', '视频将显示所选原文局部，公开前请确认使用权限。') + '</p>' : ''}
 ${blocks ? `<button class="link" data-edit>${tr('Fix issues before rendering', '请先修正分镜问题')} ${icon('arrow', 15)}</button>` : ''}
 <button data-encode class="accent generate" ${blocks ? 'disabled' : ''}>${icon('video')} ${tr('Render video', '生成视频')}</button>
 <p class="hint">${tr('MP4 when available, WebM otherwise. 30 fps with burned-in captions. Video stays in this browser.', '优先 MP4，兼容时可回退到 WebM。30 帧，内嵌字幕，全程在浏览器渲染。')}</p>
 <button class="bordered generate" data-html ${blocks ? 'disabled' : ''}>${icon('cursor', 17)} ${tr('Interactive file · HTML', '离线互动短片 · HTML')}</button>
 <p class="hint">${tr('One file with the player, cited text, selected figure regions and optional audio. Open it in a browser, even offline.', '一个文件内含播放器、引用段落、框选图像和可选音轨。用浏览器打开，离线也能互动。')}</p>
 <div class="rule"></div><h3>${tr('Project & extras', '项目与素材')}</h3>
 <div class="row wrap"><button class="bordered tiny" data-save-json>${icon('download', 14)} JSON</button><button class="bordered tiny" data-captions>${tr('Subtitles', '字幕')} SRT</button>
 <button class="bordered tiny" data-poster ${blocks ? 'disabled' : ''}>${tr('Poster', '封面')} PNG</button></div>
 <label class="toggle-line"><input type="checkbox" name="allSources">${tr('Keep unused excerpts in JSON', 'JSON 也保留未使用的材料')}</label>
 <p class="hint">${tr('The project includes the cited text, timing and diagrams. Audio and PDFs are separate. Check permissions before sharing.', '项目包含引用段落、时间和示意参数。音轨和 PDF 独立保存。公开前请核对分享权限。')}</p>`;
  const change = (sel: string, action: (v: string) => void) => {
    const node = box.querySelector<HTMLSelectElement>('[name=' + sel + ']');
    if (node) node.onchange = () => action(node.value);
  };
  change('speaker', (n) => (speaker = +n));
  change('layout', (v) => (orientation = v as typeof orientation));
  change('size', (v) => (quality = v as typeof quality));
  on(box, '[data-save-json]', () =>
    saveStory(s, el<HTMLInputElement>('[name=allSources]', box).checked),
  );
  on(box, '[data-captions]', () => download(base + '.srt', toSrt(s), 'text/plain;charset=utf-8'));
  on(box, '[data-poster]', () => {
    try {
      requireGrounded(s);
      const c = document.createElement('canvas');
      const q = Number(quality);
      c.width = orientation === 'portrait' ? q : Math.round((q * 16) / 9);
      c.height = orientation === 'portrait' ? Math.round((q * 16) / 9) : q;
      paintFrame(c.getContext('2d')!, s, sceneStart(s, ws.index) + s.scenes[ws.index].seconds * 0.57, {
        layout: orientation,
        frames: ws.frames,
      });
      c.toBlob((blob) => {
        if (blob) download(base + '.png', blob);
      });
    } catch (e) {
      failure(e);
    }
  });
  on(box, '[data-setup]', setup);
  on(box, '[data-fix],[data-edit]', (b) => ctx.go(Math.max(0, Number(b.dataset.fix ?? ws.index))));
  on(box, '[data-audio]', async () => {
    if (!track) return;
    try {
      const res = rec
        ? rec.blob
        : await fetch(track).then((r) => {
            if (!r.ok) throw new Error('Audio ' + r.status);
            return r.blob();
          });
      download(base + '.' + (rec?.ext ?? 'mp3'), res);
    } catch (e) {
      failure(e);
    }
  });
  const add = (story: Story, blob: Blob, ext: string, ai = false) => {
    ws.story = story;
    ws.attachAudio(blob, ext, ai);
    ctx.show();
    toast(tr('Audio attached. Preview the timing.', '音轨已绑定，请预览节奏。'));
  };
  const picker = el<HTMLInputElement>('[name=custom-audio]', box);
  on(box, '[data-add-audio]', () => picker.click());
  picker.onchange = () => {
    const file = picker.files?.[0];
    picker.value = '';
    if (!file) return;
    ctx.stop();
    void jobs.run(
      tr('Reading the audio file', '读取音频文件'),
      async (signal) => {
        if (file.size > 24 * 1024 * 1024 || !audioExt[file.type])
          throw new Error(
            tr('Choose a common audio file under 24 MB.', '请选择小于 24 MB 的常用音频文件。'),
          );
        const decoder = new OfflineAudioContext(1, 1, 24000);
        const decoded = await decoder.decodeAudioData(await file.arrayBuffer());
        signal.throwIfAborted();
        return align(s, decoded.duration);
      },
      (story) => add(story, file, audioExt[file.type]),
    );
  };
  on(box, '[data-speech-api]', () => {
    ctx.stop();
    speechSettings(s, jobs, add);
  });
  on(box, '[data-tts]', () => {
    ctx.stop();
    void jobs.run(
      tr('Rendering speech locally', '正在本机合成配音'),
      (signal) => speech(s, speaker, signal),
      (r) => add(r.story, r.blob, 'wav', true),
    );
  });
  on(box, '[data-keep]', () => {
    ctx.stop();
    const d = modal(
      tr('Add to my library', '加入我的片库'),
      `
     <p>${esc(s.title)}</p>
     <p class="hint">${tr('The film includes cited text, selected figure regions and the current audio. The full PDF and API keys stay out of the library.', '短片包含引用段落、框选的图像和当前音轨。片库不会保存整份 PDF 或 API 密钥。')}</p>
     ${local && 'indexedDB' in window ? `<label class="toggle-line"><input type="checkbox" name="keepOnDevice">${tr('Keep after closing this tab · stored in this browser until removed or cleared', '关闭标签页后保留在本机浏览器，直至删除或清除站点数据')}</label>` : ''}
     <p class="hint">${tr('By default your film lasts until this tab reloads. Export a project for a backup.', '默认仅在刷新当前页面前有效。请另存项目备份。')}</p>
     <div class="modal-actions"><button class="dark" data-add-film>${tr('Add and watch', '加入并观看')} ${icon('play', 16)}</button></div>`,
    );
    on(d, '[data-add-film]', () => {
      const keep = !!d.querySelector<HTMLInputElement>('[name=keepOnDevice]')?.checked;
      void jobs.run(
        tr('Preparing the film', '正在准备短片'),
        async (signal) => saveFilm(await pack(ws, signal), keep, signal),
        (id) => {
          ctx.watch(id);
          toast(
            keep
              ? tr('Saved in this browser', '已保存在本机浏览器')
              : tr('Added for this tab', '已加入本标签页的片库'),
          );
        },
      );
    });
  });
  on(box, '[data-html]', () => {
    const sound = !!box.querySelector<HTMLInputElement>('[name=withAudio]')?.checked;
    ctx.stop();
    void jobs.run(
      tr('Packing an offline player', '打包离线播放器'),
      async (signal) => {
        const { portable } = await import('./portable.ts');
        return portable(await pack(ws, signal, sound, true), signal);
      },
      (blob) => download(base + '.html', blob),
    );
  });
  on(box, '[data-encode]', () => {
    const sound = box.querySelector<HTMLInputElement>('[name=withAudio]')?.checked ? track : undefined;
    ctx.stop();
    void jobs.run(
      tr('Rendering on this device', '正在本机生成视频'),
      async (signal, report) => {
        const { exportMovie } = await import('./encode.ts');
        return exportMovie(s, {
          pages: ws.frames,
          ai: !!sound && ai,
          layout: orientation,
          short: Number(quality) as 540 | 720 | 1080,
          sound,
          signal,
          onFrame: (n, ext) => report(ext.toUpperCase() + ' · ' + n + '%', n),
        });
      },
      ({ blob, format }) => {
        const filename = base + '.' + format;
        const url = URL.createObjectURL(blob);
        const d = modal(
          tr('Your film is ready', '短片已生成'),
          `<video controls playsinline src="${esc(url)}"></video>
    <p class="hint">${esc(filename)} · ${(blob.size / 1024 / 1024).toFixed(1)} MB · ${sound ? tr('With audio', '含音轨') : tr('Silent', '无音轨')}</p>
    <div class="modal-actions"><button class="bordered" data-srt>${tr('Save SRT', '下载字幕')}</button><a class="dark" data-movie href="${esc(url)}" download="${esc(filename)}">${icon('download', 17)} ${tr('Save ', '下载 ')}${format.toUpperCase()}</a></div>`,
        );
        on(d, '[data-srt]', () => download(base + '.srt', toSrt(s), 'text/plain;charset=utf-8'));
        const video = el<HTMLVideoElement>('video', d);
        d.addEventListener(
          'close',
          () => {
            video.pause();
            video.removeAttribute('src');
            video.load();
            URL.revokeObjectURL(url);
          },
          { once: true },
        );
      },
    );
  });
}
