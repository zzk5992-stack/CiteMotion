import { scanFigures, withFigures, type Suggestion } from '../core/gallery.ts';
import { extractive } from '../core/planner.ts';
import { raster } from './region.ts';
import { tr, on, modal, el, esc, icon, toast } from './ui.ts';
import type { Context } from './drafting.ts';

export function findIllustrations(ctx: Context) {
  const { ws, jobs } = ctx;
  const file = ws.paperFile(),
    hash = ws.plan.paper.sha256;
  if (!file || !hash) return;
  ctx.stop();
  void jobs.run(
    tr('Looking for figures and tables', '在 PDF 中查找原图和表格'),
    async (signal, report) => {
      const [pdf, worker] = await Promise.all([
        import('pdfjs-dist/legacy/build/pdf.mjs'),
        import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
      ]);
      pdf.GlobalWorkerOptions.workerSrc = worker.default;
      const bytes = new Uint8Array(await file.arrayBuffer());
      return scanFigures(
        pdf,
        bytes,
        hash,
        (w, h) => {
          const c = document.createElement('canvas');
          c.width = w;
          c.height = h;
          return c;
        },
        signal,
        (n, total) => report(tr('Page ', '第 ') + n + ' / ' + total, Math.round((n * 100) / total)),
      );
    },
    (items) => {
      if (!items.length) {
        modal(
          tr('No clear matches', '未找到合适的图注'),
          `<p>${tr('Try a text-based PDF with numbered captions. You can still open a scene in Edit and frame an illustration on its source page by hand.', '适合带有可选中文本和编号图注的 PDF。也可在「编辑」中打开镜头，手动在引用页框选图示。')}</p>`,
        );
        return;
      }
      select(items, (chosen) => {
        const pages = Array.from(new Set(chosen.map((q) => q.page)));
        const { paper, picks } = withFigures(ws.plan.paper, chosen);
        const plan = { ...ws.plan, paper, picks };
        void jobs.run(
          tr('Preparing selected figures', '准备已选图表'),
          async (signal) => {
            const story = extractive(plan);
            const images = await raster(file, hash, pages, signal);
            return { story, images };
          },
          ({ story, images }) => {
            ws.frames.clear();
            for (const [k, v] of images) ws.frames.set(k, v);
            ws.replace(story, tr('Figure captions', '图注摘读'));
            ws.plan = plan;
            ctx.show();
            toast(
              tr(
                'Check the crops in Edit. Your writer can now narrate the captions.',
                '请在「编辑」中检查选区。现在可以选择模型，依据图注生成讲解。',
              ),
            );
          },
        );
      });
    },
  );
}

function select(items: Suggestion[], apply: (items: Suggestion[]) => void) {
  const d = modal(
    tr('Start with figures', '从原图和表格起稿'),
    `
 <p class="gallery-note">${tr('Pick up to 4 in story order. These are suggested crops. Verify labels, legends and captions, then adjust in Edit. Models only receive the selected caption text if you ask for narration.', '按顺序选 1 至 4 张。这些是自动建议的选区，请核对图注、坐标轴和图例，可在「编辑」中调整。若调用模型起稿，图表部分只发送已选图注文字。')}</p>
 <div class="gallery-list">${items
   .map(
     (v, i) => `<article>
 <button class="figure-choice" data-figure="${i}" aria-pressed="false"><span class="preview-image"></span><span class="gallery-label"><strong>${esc(v.label)}</strong><span>${tr('Page ', '第 ') + v.page + tr('', ' 页')}</span><span class="number">+</span></span></button>
 <details><summary>${tr('Read caption', '查看图注')}</summary><p>${esc(v.text)}</p></details>
 </article>`,
   )
   .join('')}</div>
 <div class="modal-actions gallery-actions"><span class="mono counter">0 / 4</span><span class="grow"></span><button class="link" data-clear>${tr('Clear', '清空')}</button>
 <button class="dark" data-use-figures disabled>${tr('Build draft', '生成图注分镜')} ${icon('arrow', 16)}</button></div>`,
    true,
  );
  d.classList.add('figure-dialog');
  let ids: number[] = [];
  const cells = Array.from(d.querySelectorAll<HTMLButtonElement>('[data-figure]'));
  const update = () => {
    for (const [i, node] of cells.entries()) {
      const at = ids.indexOf(i);
      node.setAttribute('aria-pressed', String(at >= 0));
      el('.number', node).textContent = at < 0 ? '+' : String(at + 1);
      node.disabled = at < 0 && ids.length >= 4;
    }
    el('.counter', d).textContent = ids.length + ' / 4';
    el<HTMLButtonElement>('[data-use-figures]', d).disabled = !ids.length;
  };
  for (const [i, node] of cells.entries()) {
    const c = items[i].thumbnail.image as HTMLCanvasElement;
    c.setAttribute('aria-hidden', 'true');
    el('.preview-image', node).append(c);
    node.onclick = () => {
      ids = ids.includes(i) ? ids.filter((q) => q !== i) : [...ids, i];
      update();
    };
  }
  on(d, '[data-clear]', () => {
    ids = [];
    update();
  });
  on(d, '[data-use-figures]', () => {
    d.close();
    apply(ids.map((i) => items[i]));
  });
}
