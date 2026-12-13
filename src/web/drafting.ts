import {
  angleNames,
  angles,
  compilePlan,
  extractive,
  makePrompt,
  modelObject,
  passages,
  reviewPrompt,
  reviewSchema,
  screenReview,
  type ModelUse,
  type RequestPlan,
  type PlanResult,
  type ReviewResult,
} from '../core/planner.ts';
import { sourceForReview } from '../core/edit.ts';
import { type Language, type Story } from '../core/story.ts';
import { audit } from '../core/grounding.ts';
import { tr, on, option, el, esc, icon, toast } from './ui.ts';
import { askModel, proofread, testModel } from './api.ts';
import { approve, config, bindModel, modelPanel, handoff, usage } from './connections.ts';
import { type Workspace } from './session.ts';
import { type Jobs, failure } from './jobs.ts';
import { findIllustrations } from './gallery.ts';
import { inputBlock, pdfPicker, selectDialog, excerptList } from './sources.ts';

export type Context = {
  watch: (id: string) => void;
  ws: Workspace;
  jobs: Jobs;
  show: () => void;
  stop: () => void;
  go: (i: number) => void;
  aside: () => void;
};
const pasted = (): ModelUse => ({ model: '', provider: 'paste', ms: 0 });

function test(ctx: Context, isReview = false) {
  const { ws, jobs } = ctx;
  try {
    const c = isReview ? config(ws.critic, ws.author) : config(ws.author);
    ctx.stop();
    approve(
      c,
      undefined,
      () =>
        void jobs.run(
          tr('Testing the connection', '测试连接'),
          (signal) => testModel(c, signal),
          (result) => toast(tr('Test passed · ', '测试通过 · ') + usage(result.usage)),
        ),
    );
  } catch (e) {
    failure(e);
  }
}
function generate(ctx: Context) {
  const { ws, jobs } = ctx;
  const plan: RequestPlan = { ...ws.plan, picks: passages(ws.plan).map((e) => e.id) };
  ctx.stop();
  const done = (result: PlanResult) => {
    ws.replace(result.story, usage(result.usage), result.usage, true);
    ws.plan = plan;
    ctx.show();
    toast(tr('Draft ready. Check the evidence.', '已生成分镜，请核对依据。'));
  };
  try {
    if (ws.author.mode === 'basic') {
      ws.replace(extractive(plan), tr('Source excerpts', '原文摘读'), undefined, true);
      ws.plan = plan;
      ctx.show();
      return;
    }
    const prompt = makePrompt(plan);
    if (ws.author.mode === 'paste')
      return handoff(prompt, (raw) => {
        const info = pasted();
        done({ story: compilePlan(plan, modelObject(raw, info)), usage: info });
      });
    const c = config(ws.author);
    approve(
      c,
      prompt,
      () =>
        void jobs.run(
          tr('Writing the narration', '正在撰写讲解'),
          (signal, report) => {
            report(tr('Waiting for ', '等待模型返回 · ') + c.model);
            return askModel(c, plan, signal);
          },
          done,
        ),
    );
  } catch (e) {
    failure(e);
  }
}
function review(ctx: Context, indices: number[]) {
  const { ws, jobs } = ctx;
  try {
    const { story, original } = sourceForReview(ws.story, indices);
    const prompt = reviewPrompt(story);
    const done = (r: ReviewResult) => {
      ws.review = { ...r, notes: r.notes.map((a) => ({ ...a, scene: original[a.scene - 1] + 1 })) };
      ws.reviewed = original;
      ctx.aside();
    };
    ctx.stop();
    if (ws.critic.mode === 'paste')
      return handoff(prompt, (raw) => {
        const info = pasted();
        const r = reviewSchema.safeParse(modelObject(raw, info));
        if (!r.success || r.data.notes.some((n) => n.scene > original.length))
          throw new Error(tr('Invalid review response.', '复核返回格式有误。'));
        done({ ...screenReview(story, r.data.notes), usage: info });
      });
    const c = config(ws.critic, ws.author);
    approve(
      c,
      prompt,
      () =>
        void jobs.run(
          tr('Reviewing selected scenes', '正在复核所选分镜'),
          (signal) => proofread(c, story, signal),
          done,
        ),
    );
  } catch (e) {
    failure(e);
  }
}

export function sources(box: HTMLElement, ctx: Context, galleryExample = false) {
  const { ws, jobs } = ctx,
    p = ws.plan;
  const update = () => sources(box, ctx);
  const assign = (story: Story, label: string) => {
    ws.replace(story, label);
    ctx.show();
  };
  const basic = ws.author.mode === 'basic';
  box.innerHTML = `<div class="pane-head"><h2>${tr('Source', '原文')}</h2><span class="step">01</span></div>
 ${inputBlock()}
 <div class="rule"></div>
 <div class="paper-name">${icon('page', 16)}<b title="${esc(p.paper.title)}">${esc(p.paper.title)}</b></div>
 ${ws.paperFile() && p.paper.sha256 === ws.story.paper.sha256 ? `<button class="soft find-figures" data-gallery>${icon('grid', 16)} ${tr('Find figures & tables', '从原图和表格起稿')} ${icon('arrow', 14)}</button>` : ''}
 <div class="row-between pair"><label>${tr('Focus', '讲解角度')}<select name="angle">${angles.map((a) => option(a, tr(...angleNames[a]), p.angle)).join('')}</select></label>
 <label>${tr('Language', '讲解语言')}<select name="lang">${option('zh', '中文', p.lang)}${option('en', 'English', p.lang)}</select></label></div>
 <div class="row-between"><h3>${tr('Excerpts', '分镜材料')} <small class="muted">${passages(p).length} / ${p.paper.evidence.length}</small></h3>
 <button class="link" data-all>${tr('Select & order', '选择与排序')} ${icon('right', 14)}</button></div>
 ${excerptList(p)}
 ${modelPanel(ws.author)}
 <button class="accent generate" data-generate>${icon('video')}${basic ? tr('Make a reading draft', '生成摘读分镜') : ws.author.mode === 'paste' ? tr('Open prompt', '打开提示词') : tr('Generate storyboard', '生成讲解与分镜')}</button>
 `;
  on(box, '[data-gallery]', () => findIllustrations(ctx));
  const sample = pdfPicker(box, (title, action) => {
    const showGallery = galleryExample;
    galleryExample = false;
    ctx.stop();
    void jobs.run(title, action, (loaded) => {
      if (loaded.file && loaded.paper.sha256) ws.attachPaper(loaded.file, loaded.paper.sha256);
      if (loaded.story) assign(loaded.story, tr('Imported project', '导入的项目'));
      else {
        const plan = { paper: loaded.paper, lang: p.lang, angle: p.angle };
        ws.replace(extractive(plan), tr('Source excerpts', '原文摘读'));
        ws.plan = plan;
        ctx.show();
        if (showGallery && loaded.file) {
          queueMicrotask(() => findIllustrations(ctx));
          return;
        }
        toast(
          tr(
            'Source ready. Check the selected excerpts before generating.',
            '已生成摘读预览。先确认选段，再决定是否调用模型。',
          ),
        );
      }
    });
  });
  if (galleryExample) sample();
  el<HTMLSelectElement>('[name=angle]', box).onchange = (e) => {
    p.angle = (e.currentTarget as HTMLSelectElement).value as RequestPlan['angle'];
    if (!passages(p).some((e) => e.figure)) p.picks = undefined;
    update();
  };
  el<HTMLSelectElement>('[name=lang]', box).onchange = (e) => {
    p.lang = (e.currentTarget as HTMLSelectElement).value as Language;
  };
  on(box, '[data-pick],[data-all]', (b) => {
    ctx.stop();
    selectDialog(
      p,
      (ids, paper) => {
        p.picks = ids;
        p.paper = paper;
        update();
      },
      Number(b.dataset.pick) || undefined,
    );
  });
  bindModel(
    el('.model-panel', box),
    ws.author,
    () => {
      update();
      if (ws.panel === 'review') ctx.aside();
    },
    () => test(ctx),
  );
  on(box, '[data-generate]', () => generate(ctx));
}
export function checks(story: Story) {
  const issue = audit(story);
  return `<div class="warnings">${issue.length ? issue.map((f) => `<button class="notice ${f.level}" data-fix="${f.scene}"><b>${f.scene >= 0 ? '#' + (f.scene + 1) : tr('Film', '片名')} · ${f.level === 'block' ? tr('Blocks video', '阻止导出') : tr('Check', '核对')}</b>${esc(f[story.lang])}</button>`).join('') : `<div class="clear">${icon('check', 17)} ${tr('No rule violations detected', '规则检查未发现问题')}</div>`}</div>`;
}
export function reviewPanel(box: HTMLElement, ctx: Context) {
  const { ws } = ctx,
    r = ws.review;
  const scenes = ws.story.scenes;
  box.innerHTML = `<h3>${tr('Automatic checks', '自动检查')}</h3>
 <p class="hint">${tr('Checks numbers, conditions and diagram inputs. A human must still check meaning and attribution.', '检查数字、条件和绘图依据。语义及归属仍需人工核对。')}</p>
 ${checks(ws.story)}
 <div class="rule"></div>
 <div class="row-between"><h3>${tr('Independent review', '独立复核')}</h3><button class="link" data-current>${tr('Current only', '仅当前镜头')}</button></div>
 <div class="scope">${scenes.map((s, i) => `<label><input type="checkbox" value="${i}" ${!r || ws.reviewed.includes(i) ? 'checked' : ''}> <span>${i + 1}. ${esc(s.title)}</span></label>`).join('')}</div>
 ${modelPanel(ws.critic, ws.author)}
 <button class="dark generate" data-review>${icon('check')} ${tr('Review selected scenes', '复核选中镜头')}</button>
 ${
   r
     ? `<div class="results"><div class="hint">${esc(usage(r.usage))} · ${tr('Reviewed', '已复核')} ${ws.reviewed.map((i) => '#' + (i + 1)).join(' ')}</div>
 ${r.notes.length ? r.notes.map((n) => `<button class="notice review" data-fix="${n.scene - 1}"><b>#${n.scene} · ${n.severity === 'issue' ? tr('Possible issue', '疑似问题') : tr('Check', '核对')}</b>${esc(n.detail)}</button>`).join('') : `<p class="hint">${tr('No suggestions retained.', '没有保留的复核意见。')}</p>`}
 ${r.discarded ? `<p class="hint">${tr('Excluded suggestions with new numbers', '已过滤引入新数字的建议')} · ${r.discarded}</p>` : ''}</div>`
     : ''
 }
 <p class="hint">${tr('Suggestions never edit the draft automatically.', '复核建议不会自动修改原稿。')}</p>`;
  const inputs = () => [...box.querySelectorAll<HTMLInputElement>('.scope input')];
  on(box, '[data-current]', () => inputs().forEach((b, i) => (b.checked = ws.index === i)));
  bindModel(
    el('.model-panel', box),
    ws.critic,
    () => ctx.aside(),
    () => test(ctx, true),
  );
  on(box, '[data-review]', () =>
    review(
      ctx,
      inputs()
        .filter((c) => c.checked)
        .map((n) => Number(n.value)),
    ),
  );
  on(box, '[data-fix]', (n) => ctx.go(Math.max(0, Number(n.dataset.fix))));
}
