import { evidenceOf, regionSchema, type Region } from '../core/story.ts';
import { lensControl } from './lens.ts';
import { detailArea, drawHighlight } from '../renderer/figure.ts';
import {
  pageKey,
  pageImages,
  figurePages,
  figureImage,
  sourceRect,
  type PageImage,
} from '../core/figures.ts';
import { maxBytes } from '../core/extract.ts';
import { clamp } from '../core/time.ts';
import { tr, modal, on, el, toast, icon } from './ui.ts';
import type { Context } from './drafting.ts';

export async function raster(file: Blob, hash: string, pages: number[], signal: AbortSignal) {
  if (file.size > maxBytes) throw new Error(tr('Maximum size is 40 MB.', '文件大小上限为 40 MB。'));
  const [pdf, worker] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
  ]);
  pdf.GlobalWorkerOptions.workerSrc = worker.default;
  return pageImages(
    pdf,
    new Uint8Array(await file.arrayBuffer()),
    hash,
    pages,
    (w, h) => {
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      return canvas;
    },
    signal,
  );
}
export function bindRegion(box: HTMLElement, ctx: Context) {
  const { ws, jobs } = ctx;
  const story = ws.story,
    scene = story.scenes[ws.index];
  const hash = story.paper.sha256;
  if (!hash) return;
  const page = evidenceOf(story, scene).page;
  const key = pageKey(hash, page);
  on(box, '[data-focus]', () => {
    const art = scene.art;
    const image = figureImage(story, scene, ws.frames);
    if (!image || art.kind !== 'figure') return;
    ctx.stop();
    const dialog = modal(
      tr('Guide the viewer', '设置镜头重点'),
      `
     <div class="focus-mode"><label><input type="radio" name="effect" value="zoom" ${art.focus?.mode !== 'highlight' ? 'checked' : ''}>${tr('Zoom and return', '推近再拉回')}</label>
     <label><input type="radio" name="effect" value="highlight" ${art.focus?.mode === 'highlight' ? 'checked' : ''}>${tr('Highlight on full figure', '在全图中标注')}</label></div>
     <p class="hint">${tr('Drag on the thumbnail. Keep axes and legends visible when comparing results.', '拖动下方缩略图选择重点。对比结果时，建议保留坐标轴和图例。')}</p>
     <div class="focus-preview"><canvas width="626" height="495" aria-label="${tr('Detail preview', '特写预览')}"></canvas></div>
     <div data-focus-pick></div>
     <div class="modal-actions"><button class="bordered" data-no-focus>${tr('Full figure only', '只看全图')}</button><button class="dark" data-use-focus>${tr('Apply to scene', '应用到镜头')}</button></div>`,
    );
    const c = el<HTMLCanvasElement>('.focus-preview canvas', dialog);
    const pixels = sourceRect(image, art.region);
    let focus = art.focus ?? { x: 0.5, y: 0.5, zoom: 2 };
    const preview = () => {
      const mark = el<HTMLInputElement>('[value=highlight]', dialog).checked;
      const area = detailArea(pixels.w, pixels.h, focus);
      const v = mark ? { x: 0, y: 0, w: 1, h: 1 } : area;
      const g = c.getContext('2d')!;
      const w = pixels.w * v.w,
        h = pixels.h * v.h;
      const size = Math.min(c.width / w, c.height / h);
      g.clearRect(0, 0, c.width, c.height);
      g.drawImage(
        image.image,
        pixels.x + pixels.w * v.x,
        pixels.y + pixels.h * v.y,
        w,
        h,
        (c.width - size * w) / 2,
        (c.height - size * h) / 2,
        size * w,
        size * h,
      );
      if (mark)
        drawHighlight(
          g,
          { x: (c.width - size * w) / 2, y: (c.height - size * h) / 2, w: size * w, h: size * h },
          area,
          1,
        );
      el('[data-focus-pick] .range span', dialog).firstChild!.textContent = mark
        ? tr('Focus scale ', '标注范围 ')
        : tr('Magnification ', '放大倍数 ');
    };
    dialog.querySelectorAll<HTMLInputElement>('[name=effect]').forEach((b) => (b.onchange = preview));
    lensControl(el('[data-focus-pick]', dialog), image, art.region, focus, (value) => {
      focus = value;
      preview();
    });
    preview();
    const save = (use: boolean) => {
      if (use && focus.zoom > 1)
        art.focus = {
          ...focus,
          mode: el<HTMLInputElement>('[value=highlight]', dialog).checked ? 'highlight' : 'zoom',
        };
      else delete art.focus;
      dialog.close();
      ws.invalidate();
      ctx.show();
    };
    on(dialog, '[data-use-focus]', () => save(true));
    on(dialog, '[data-no-focus]', () => save(false));
  });
  const show = (image: PageImage) => {
    picker(image, page, scene.art.kind === 'figure' ? scene.art.region : undefined, (region) => {
      scene.art = { kind: 'figure', region };
      const source = evidenceOf(story, scene);
      if (source.figure) {
        source.figure = region;
        const planEvidence = ws.plan.paper.evidence.find(
          (e) => e.id === source.id && e.page === page && e.text === source.text,
        );
        if (planEvidence?.figure && ws.plan.paper.sha256 === hash) planEvidence.figure = region;
      }
      ws.invalidate();
      ctx.show();
    });
  };
  const load = (file: Blob, relink = false) => {
    ctx.stop();
    const pages = [...new Set([...figurePages(story), page])].slice(-8);
    void jobs.run(
      tr('Checking the PDF and rendering pages', '检查原文并渲染页面'),
      (signal) => raster(file, hash, pages, signal),
      (imgs) => {
        ws.attachPaper(file, hash);
        ws.frames.clear();
        for (const [k, v] of imgs) ws.frames.set(k, v);
        if (relink && scene.art.kind === 'figure') {
          ctx.show();
          toast(tr('PDF matched and relinked.', 'PDF 指纹一致，已关联。'));
        } else show(imgs.get(key)!);
      },
    );
  };
  const input = el<HTMLInputElement>('[name=relink]', box);
  input.onchange = () => {
    const f = input.files?.[0];
    input.value = '';
    if (f) load(f, true);
  };
  on(box, '[data-crop]', () => {
    ctx.stop();
    const file = ws.paperFile();
    const image = ws.frames.get(key);
    if (image) show(image);
    else if (file) load(file);
    else input.click();
  });
}
export function cropField(ctx: Context) {
  const { ws } = ctx;
  const story = ws.story,
    e = evidenceOf(story, story.scenes[ws.index]);
  if (!story.paper.sha256) return '';
  const scene = story.scenes[ws.index],
    art = scene.art;
  const focus =
    art.kind === 'figure' && figureImage(story, scene, ws.frames)
      ? `<button class="bordered" data-focus>${icon('search', 16)} ${art.focus ? (art.focus.mode === 'highlight' ? tr('Edit highlight', '编辑标注') : tr('Close-up · ', '特写 · ') + art.focus.zoom.toFixed(1) + '×') : tr('Zoom or highlight', '特写或标注')}</button>`
      : '';
  return `<div class="crop-action"><input type="file" hidden name="relink" accept=".pdf,application/pdf"><button class="soft" data-crop>${icon('page', 16)} ${ws.paperFile() ? tr('Frame a figure on p. ' + e.page, '框选原文第 ' + e.page + ' 页的图表') : tr('Attach the original PDF', '关联原始 PDF')}</button>${focus}</div>`;
}
function picker(page: PageImage, n: number, prior: Region | undefined, apply: (r: Region) => void) {
  const d = modal(
    tr('Frame a figure · p. ' + n, '框选图表 · 第 ' + n + ' 页'),
    `
 <p class="hint">${tr('Drag over a diagram or table. Only the area inside the green border will appear in the video.', '拖动画出选区，只有绿色框内的内容会出现在视频中。')}</p>
 <div class="paper-crop"><canvas width="${page.width}" height="${page.height}"></canvas><span class="rect"></span></div>
 <details><summary>${tr('Adjust the rectangle (%)', '精确调整选区（百分比）')}</summary><div class="rect-fields">${(['x', 'y', 'w', 'h'] as const).map((id, i) => `<label>${tr(['Left', 'Top', 'Width', 'Height'][i], ['左边距', '上边距', '宽度', '高度'][i])}<input name="${id}" type="number" min="0" max="100" step="0.1"></label>`).join('')}</div></details>
 <p class="hint">${tr('The PDF stays here. Story JSON stores a page reference and coordinates. Check the figure and the right to share it.', 'PDF 保留在本机。项目只记下页码和选区坐标。请核对图意与分享权限。')}</p>
 <div class="modal-actions"><button class="bordered" data-full>${tr('Full page', '整页')}</button><button class="dark" data-use-fig>${tr('Use region', '使用选区')}</button></div>`,
    true,
  );
  const canvas = el<HTMLCanvasElement>('canvas', d),
    parent = el('.paper-crop', d),
    rect = el('.rect', d),
    save = el<HTMLButtonElement>('[data-use-fig]', d);
  parent.style.setProperty('--aspect', String(page.width / page.height));
  canvas.getContext('2d')!.drawImage(page.image, 0, 0);
  const keys = ['x', 'y', 'w', 'h'] as const;
  const fields = keys.map((k) => el<HTMLInputElement>('[name=' + k + ']', d));
  let current: Region = prior ?? { x: 0.08, y: 0.18, w: 0.84, h: 0.35 };
  const draw = (sync = true) => {
    const { x, y, w, h } = current;
    save.disabled = !regionSchema.safeParse(current).success;
    rect.style.left = x * 100 + '%';
    rect.style.top = y * 100 + '%';
    rect.style.width = w * 100 + '%';
    rect.style.height = h * 100 + '%';
    rect.classList.toggle('bad', save.disabled);
    if (sync) keys.forEach((k, i) => (fields[i].value = String(Number((current[k] * 100).toFixed(2)))));
  };
  for (const [idx, field] of fields.entries()) {
    field.oninput = () => {
      current[keys[idx]] = clamp(Number(field.value) / 100);
      draw(false);
    };
  }
  const point = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    return [clamp((e.clientX - r.left) / r.width), clamp((e.clientY - r.top) / r.height)];
  };
  let start: number[] | undefined;
  canvas.onpointerdown = (e) => {
    if (e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    start = point(e);
  };
  canvas.onpointermove = (e) => {
    if (!start || !canvas.hasPointerCapture(e.pointerId)) return;
    const [u, v] = point(e),
      [x, y] = start;
    current = { x: Math.min(x, u), y: Math.min(y, v), w: Math.abs(u - x), h: Math.abs(v - y) };
    draw();
  };
  canvas.onpointerup = canvas.onpointercancel = () => {
    start = undefined;
  };
  on(d, '[data-full]', () => {
    current = { x: 0, y: 0, w: 1, h: 1 };
    draw();
  });
  on(d, '[data-use-fig]', () => {
    const region = regionSchema.parse(current);
    d.close();
    apply(region);
  });
  draw();
}
