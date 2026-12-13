import { examplePdf } from '../core/example.ts';
import { fromText, maxBytes, parseArxiv } from '../core/extract.ts';
import { passages, type RequestPlan } from '../core/planner.ts';
import { paperSchema, parseStory, type Paper, type Story, type Evidence } from '../core/story.ts';
import { describeArt, evidenceArt } from '../core/visuals.ts';
import { local, readDocument, getArxiv } from './api.ts';
import { el, tr, esc, icon, ico, on, lang, modal, message } from './ui.ts';

export type Loaded = { paper: Paper; story?: Story; file?: Blob };
export type Loader = (
  title: string,
  work: (signal: AbortSignal, progress: (s: string) => void) => Promise<Loaded>,
) => void;
export function readSource(blob: File, load: Loader) {
  const lower = blob.name.toLowerCase();
  load(tr('Opening your file', '正在打开文件'), async (signal, progress) => {
    if (blob.size > maxBytes) throw new Error(tr('40 MB maximum.', '文件不能超过 40 MB。'));
    if (lower.endsWith('.pdf') || blob.type === 'application/pdf') return read(blob, signal, progress);
    if (blob.size > 1024 * 1024)
      throw new Error(tr('Text and JSON files must be below 1 MB.', '文本或 JSON 文件最大 1 MB。'));
    const text = await blob.text();
    if (lower.endsWith('.json')) {
      let obj;
      try {
        obj = JSON.parse(text);
      } catch {
        throw new Error(tr('Invalid JSON file.', 'JSON 文件不完整。'));
      }
      if (obj?.scenes) {
        const story = parseStory(obj);
        if (story.scenes.some((s) => !story.paper.evidence.some((e) => e.id === s.evidence)))
          throw new Error(tr('A scene references a missing excerpt.', '分镜引用的原文不存在。'));
        return { paper: story.paper, story };
      }
      const schema = paperSchema.safeParse(obj);
      if (!schema.success)
        throw new Error(
          tr(
            'Select CiteMotion story JSON or use Paste with a model response.',
            '请选择 CiteMotion 项目文件。模型返回的 JSON 需要在提示词对话框中粘贴。',
          ),
        );
      return { paper: schema.data };
    }
    if (!/\.(?:txt|md)$/i.test(lower))
      throw new Error(tr('Choose a PDF, TXT, MD or JSON file.', '选择 PDF、TXT、MD 或 JSON 文件。'));
    return { paper: fromText(blob.name.replace(/\.[^.]*$/, ''), text) };
  });
}
async function read(blob: Blob, signal: AbortSignal, notify: (s: string) => void): Promise<Loaded> {
  const paper = await readDocument(blob, (n, total) => {
    signal.throwIfAborted();
    notify(tr('Reading page ', '读取第 ') + n + ' / ' + total);
  });
  return { paper, file: blob };
}
export function pdfPicker(box: HTMLElement, load: Loader) {
  const input = el<HTMLInputElement>('input[type=file]', box);
  const sample = () =>
    readSource(new File([examplePdf()], 'example.pdf', { type: 'application/pdf' }), load);
  on(box, '[data-input=sample]', sample);
  const drop = el('.drop', box);
  drop.onclick = () => input.click();
  input.onchange = () => {
    if (input.files?.[0]) readSource(input.files[0], load);
    input.value = '';
  };
  drop.ondragover = (e) => {
    e.preventDefault();
    drop.classList.add('over');
  };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = (e) => {
    e.preventDefault();
    drop.classList.remove('over');
    if (e.dataTransfer?.files[0]) readSource(e.dataTransfer.files[0], load);
  };
  on(box, '[data-input=paste]', () => {
    const d = modal(
      tr('Paste source passages', '粘贴论文选段'),
      `
   <label>${tr('Paper title', '论文标题')}<input name="title" maxlength="250" placeholder="${tr('Title of your paper', '文章标题')}"></label>
   <label>${tr('Use a new line for each excerpt', '每段材料单独一行')}<textarea name="excerpts" rows="8" maxlength="160000" placeholder="${tr('Paste a method, result or limitation.', '粘贴研究方法、实验结果或局限。')}"></textarea></label>
   <button class="link" data-toy>${tr('Try a synthetic example', '填入演示数据')}</button>
   <p class="hint">${tr('Your text stays in this tab until you choose to send it. Paste original lines or authorized material.', '选段保留在本标签页内。请使用原文或获准使用的材料。')}</p>
   <p class="danger" role="alert"></p>
   <div class="modal-actions"><button data-read class="dark">${tr('Choose excerpts', '选择分镜材料')} ${icon('arrow', 15)}</button></div>`,
      true,
    );
    const title = el<HTMLInputElement>('[name=title]', d),
      body = el<HTMLTextAreaElement>('[name=excerpts]', d);
    on(d, '[data-toy]', () => {
      title.value = tr('Forecasting a walk · synthetic example', '步行预测 · 合成示例');
      body.value = tr(
        'How can we measure prediction error before a turn?\nObserve 3.2 seconds and then forecast the next 4.8 seconds.\nOn simulated streets, mean error: Cedar 1.21 m; Spruce 0.94 m.\nCollect paths → Sample futures → Compute error.',
        '行人在转弯之前，未来的走向很难确定。\n先观测 3.2 秒，再预测接下来的 4.8 秒。\n在模拟街区，平均误差：甲模型 1.21 米；乙模型 0.94 米。\n采集轨迹 → 采样未来 → 计算误差。',
      );
    });
    on(d, '[data-read]', () => {
      try {
        const paper = fromText(title.value, body.value);
        d.close();
        load(tr('Reading excerpts', '读取选段'), async () => ({ paper }));
      } catch (e) {
        el('[role=alert]', d).textContent = message(e);
      }
    });
  });
  on(box, '[data-input=arxiv]', () => {
    const d = modal(
      tr('Open an arXiv paper', '打开 arXiv 论文'),
      `
   <p class="hint">${tr('Fetches a PDF from arxiv.org using just its modern identifier. No model call.', '仅向 arxiv.org 请求指定编号的 PDF。不会调用模型。')}</p>
   <label>arXiv ID / URL<input name="id" placeholder="2211.14730v2"></label>
   <p role="alert" class="danger"></p>
   <div class="modal-actions"><button data-get class="dark">${tr('Fetch PDF', '获取 PDF')}</button></div>`,
    );
    on(d, '[data-get]', () => {
      const id = parseArxiv(el<HTMLInputElement>('[name=id]', d).value);
      if (!id) {
        el('[role=alert]', d).textContent = tr(
          'Enter an ID such as 2211.14730v2.',
          '请输入有效编号，例如 2211.14730v2。',
        );
        return;
      }
      d.close();
      load(tr('Fetching arXiv PDF', '正在获取 arXiv PDF'), async (signal, report) => {
        const out = await read(await getArxiv(id, signal), signal, report);
        if (!out.paper.arxiv) out.paper.arxiv = id;
        return out;
      });
    });
  });
  return sample;
}
export const inputBlock = () => `<div class="inputs">
 <button class="drop">${icon('upload', 21)} <span>${tr('Open a PDF or project', '导入 PDF 或项目')}<small>PDF · TXT · MD · JSON</small></span></button>
 <input hidden type="file" name="document" accept=".pdf,.txt,.md,.json" />
 <div class="input-actions"><button class="link" data-input="paste">${icon('copy', 15)}${tr('Paste text', '粘贴原文')}</button>${local?.arxiv ? `<button class="link" data-input="arxiv">${icon('link', 15)}arXiv</button>` : ''}<span class="grow"></span><button data-input="sample" class="link">${tr('Try sample PDF', '示例 PDF')}</button></div>
</div>`;
function snippet(e: Evidence) {
  return `<span class="snippet"><span><b>${esc(e.label)}</b><small>${esc(describeArt(evidenceArt(e), lang))}</small></span><span>${esc(e.text)}</span></span>`;
}
export function excerptList(req: RequestPlan) {
  const rows = passages(req);
  return `<div class="chosen">${rows.map((row, i) => `<button class="pin" data-pick="${row.id}"><span class="index">${i + 1}</span>${snippet(row)}</button>`).join('')}</div>`;
}
export function selectDialog(
  req: RequestPlan,
  apply: (ids: number[], paper: Paper) => void,
  focus?: number,
) {
  let ids = passages(req).map((e) => e.id);
  const box = modal(
    tr('Select the evidence', '选择分镜依据'),
    `
 <label>${tr('Paper title', '论文标题')}<input name="paper-title" value="${esc(req.paper.title)}" maxlength="250"></label>
 <div class="row-between pin-tools"><span class="hint">${tr('Pick up to four in scene order. Check PDF extraction against the paper.', '按顺序选取最多 4 段。请对照 PDF 核查文本提取结果。')}</span>
 <button class="link" data-auto>${tr('Suggest', '自动选择')}</button><button class="link" data-none>${tr('Clear', '清空')}</button></div>
 <div class="source-grid"></div><div class="modal-actions"><span class="counter mono"></span><span class="grow"></span><button data-use class="dark">${tr('Use selection', '采用选段')}</button></div>`,
    true,
  );
  const list = el('.source-grid', box);
  const refresh = () => {
    el('.counter', box).textContent = ids.length + ' / 4';
    el<HTMLButtonElement>('[data-use]', box).disabled = !ids.length;
    list.innerHTML = req.paper.evidence
      .map((e) => {
        const i = ids.indexOf(e.id);
        return `<div class="pick-row ${i >= 0 ? 'in' : ''}" data-row="${e.id}"><button data-id="${e.id}" class="pin" aria-pressed="${i >= 0}" ${i < 0 && ids.length >= 4 ? 'disabled' : ''}><span class="index">${i >= 0 ? i + 1 : '+'}</span>${snippet(e)}</button>${i >= 0 ? `<div class="sort">${i > 0 ? ico('earlier', 'up', tr('Earlier', '前移'), 15) : ''}${i < ids.length - 1 ? ico('later', 'down', tr('Later', '后移'), 15) : ''}</div>` : ''}</div>`;
      })
      .join('');
    on(list, '[data-id]', (b) => {
      const key = Number(b.dataset.id);
      ids = ids.includes(key) ? ids.filter((id) => id !== key) : [...ids, key].slice(0, 4);
      refresh();
    });
    on(list, '[data-action]', (n) => {
      const id = Number(n.closest<HTMLElement>('[data-row]')!.dataset.row),
        i = ids.indexOf(id);
      const j = i + (n.dataset.action === 'earlier' ? -1 : 1);
      [ids[i], ids[j]] = [ids[j], ids[i]];
      refresh();
    });
  };
  refresh();
  on(box, '[data-auto]', () => {
    ids = passages({ ...req, picks: undefined }).map((e) => e.id);
    refresh();
  });
  on(box, '[data-none]', () => {
    ids = [];
    refresh();
  });
  on(box, '[data-use]', () => {
    const input = el<HTMLInputElement>('[name=paper-title]', box);
    const paper = paperSchema.safeParse({ ...req.paper, title: input.value });
    if (!paper.success) {
      input.focus();
      return;
    }
    apply(ids, paper.data);
    box.close();
  });
  if (focus) list.querySelector('[data-row="' + focus + '"]')?.scrollIntoView({ block: 'center' });
}
