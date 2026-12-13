import { type Context } from './drafting.ts';
import { rewriteScene, testModel } from './api.ts';
import { approve, config, bindModel, modelPanel, handoff, usage } from './connections.ts';
import { el, esc, lang, modal, on, option, tr, toast } from './ui.ts';
import { failure } from './jobs.ts';
import { evidenceOf, type Scene } from '../core/story.ts';
import { modelObject } from '../core/planner.ts';
import {
  proposeChange,
  rewriteInput,
  rewriteModes,
  rewritePrompt,
  wordingSchema,
  type RewriteMode,
  type RewriteResult,
} from '../core/rewrite.ts';

const names: Record<RewriteMode, [string, string]> = {
  evidence: ['Write from evidence only', '只看依据，重新写'],
  explain: ['Explain in plain language', '讲得通俗些'],
  shorten: ['Shorten the narration', '缩短讲解'],
};

type Take = RewriteResult & { mode: RewriteMode; keepTiming: boolean };
const previous = new WeakMap<Scene, { key: string; takes: Take[] }>();

export function rewriteDialog(ctx: Context) {
  ctx.stop();
  const { ws, jobs } = ctx;
  const index = ws.index,
    story = ws.story,
    scene = story.scenes[index];
  const source = evidenceOf(story, scene);
  const label = tr('Scene ', '镜头 ') + (index + 1);
  const model = ws.rewriter;
  // Bind comparisons to this exact scene. No draft or provider settings are serialized.
  const key = JSON.stringify([story.lang, source, scene]);
  const saved = previous.get(scene);
  const takes: Take[] = saved?.key === key ? saved.takes : [];
  let mode: RewriteMode = takes[0]?.mode ?? 'evidence';
  const draw = () => {
    const d = modal(
      tr('Rewrite one scene', '单镜改写') + ' · ' + label,
      `
      <div class="shot-source"><b>${esc(source.label)}</b><p>${esc(source.text)}</p></div>
      <label>${tr('Editing goal', '改写目标')}<select name="rewrite-mode">${rewriteModes.map((m) => option(m, tr(...names[m]), mode)).join('')}</select></label>
      <p class="hint" data-disclosure></p>
      <div data-rewriter></div>
      ${takes.length ? `<button class="link saved-takes" data-saved-takes>${tr('Compare suggestions · ', '对比改写建议 · ')}${takes.length} / 3</button><p class="hint">${tr('The last three suggestions stay in this tab until you change this scene. A new request uses the original scene.', '当前标签保留本镜最近三条建议。新请求仍从原稿出发，修改本镜后将重新开始。')}</p>` : ''}
      <div class="modal-actions"><button class="bordered" data-dismiss>${tr('Cancel', '取消')}</button>
      <button class="dark" data-run-rewrite></button></div>`,
    );
    const selector = el<HTMLSelectElement>('[name=rewrite-mode]', d);
    const disclose = () => {
      mode = selector.value as RewriteMode;
      el('[data-disclosure]', d).textContent =
        mode === 'evidence'
          ? tr(
              'Only this excerpt, language and illustration type go into the prompt. The model cannot see your draft or any images.',
              '提示词只包含这段依据、语言和画面类型。模型看不到当前文稿或图片。',
            )
          : tr(
              'The prompt includes this excerpt, language, illustration type and the current heading and narration of this scene. No images or other scenes.',
              '提示词包含这一镜的依据、语言、画面类型、当前标题和讲解。不附图片或其他镜头。',
            );
    };
    selector.onchange = disclose;
    disclose();
    const panel = el('[data-rewriter]', d);
    // The closed dialog remains mounted until the next modal opens.
    d.addEventListener('close', () => panel.replaceChildren(), { once: true });
    const run = el<HTMLButtonElement>('[data-run-rewrite]', d);
    const connect = () => {
      try {
        const c = config(model, ws.author);
        approve(
          c,
          undefined,
          () =>
            void jobs.run(
              tr('Testing the connection', '测试连接'),
              (signal) => testModel(c, signal),
              (r) => {
                draw();
                const active = el('dialog[open] [data-rewriter]');
                const info = document.createElement('p');
                info.className = 'clear';
                info.textContent = tr('Connected · ', '连接成功 · ') + usage(r.usage);
                active.append(info);
              },
            ),
        );
      } catch (err) {
        failure(err);
      }
    };
    const controls = () => {
      panel.innerHTML = modelPanel(model, ws.author, 'rewrite');
      bindModel(panel, model, controls, connect);
      run.textContent =
        model.mode === 'paste' ? tr('Get prompt', '获取提示词') : tr('Propose wording', '生成建议');
    };
    controls();
    on(d, '[data-dismiss]', () => d.close());
    on(d, '[data-saved-takes]', () => show(0));
    run.onclick = () => {
      try {
        const input = rewriteInput(story, index, mode);
        const prompt = rewritePrompt(input);
        if (model.mode === 'paste')
          return handoff(prompt, (raw) => {
            const words = wordingSchema.safeParse(modelObject(raw));
            if (!words.success)
              throw new Error(
                tr(
                  'Paste an object with only title and narration.',
                  '请粘贴仅含 title 和 narration 的 JSON 对象。',
                ),
              );
            preview({ words: words.data, usage: { provider: 'paste', model: '', ms: 0 } });
          });
        const c = config(model, ws.author);
        approve(
          c,
          prompt,
          () =>
            void jobs.run(
              tr('Writing a new take', '正在改写当前镜头'),
              (signal) => rewriteScene(c, input, signal),
              preview,
            ),
        );
      } catch (err) {
        failure(err);
      }
    };
  };
  const preview = (result: RewriteResult) => {
    takes.unshift({ ...result, mode, keepTiming: false });
    takes.length = Math.min(takes.length, 3);
    previous.set(scene, { key, takes });
    show(0);
  };
  const show = (selected: number) => {
    const result = takes[selected];
    mode = result.mode;
    const details = usage(result.usage);
    const d = modal(
      tr('Check edit', '对照原文') + ' · ' + label,
      `
      <div class="shot-body">
      <div class="shot-source"><b>${esc(source.label)}</b><p>${esc(source.text)}</p></div>
      ${takes.length > 1 ? `<label class="take-label">${tr('Compare suggestions', '对比改写建议')}<select data-select-take>${takes.map((take, i) => option(String(i), [String(takes.length - i), take.usage.provider === 'paste' ? tr('Pasted', '粘贴') : take.usage.provider + ' · ' + take.usage.model, tr(...names[take.mode])].join(' · '), String(selected))).join('')}</select></label>` : ''}
      <div class="shot-compare">
        <div><h3>${tr('Current', '当前')}</h3><b>${esc(scene.title)}</b><p>${esc(scene.narration)}</p></div>
        <div><h3>${tr('Suggested edit', '修改建议')}</h3><p class="hint">${esc(details)}</p>
          <label>${tr('Heading', '标题')}<input name="new-title" maxlength="86" required value="${esc(result.words.title)}"></label>
          <label>${tr('Narration', '讲解')}<textarea name="new-narration" maxlength="320" required rows="4">${esc(result.words.narration)}</textarea></label>
        </div>
      </div>
      <div data-rewrite-check aria-live="polite"></div>
      <label class="toggle-line"><input name="keep-timing" type="checkbox">${tr('Keep original duration', '保留原时长')} · ${Number(scene.seconds.toFixed(2))} s</label>
      </div>
      <p class="hint" data-timing></p>
      <div class="modal-actions">
        <button class="link" data-again>${tr('Another', '换模型')}</button><span class="grow"></span>
        <button class="bordered" data-dismiss>${tr('Keep original', '保留原稿')}</button>
        <button class="dark" data-apply-rewrite>${tr('Apply', '采用修改')}</button>
      </div>`,
      true,
    );
    d.classList.add('rewrite-view');
    const title = el<HTMLInputElement>('[name=new-title]', d);
    const words = el<HTMLTextAreaElement>('[name=new-narration]', d);
    const keep = el<HTMLInputElement>('[name=keep-timing]', d);
    const selector = d.querySelector<HTMLSelectElement>('[data-select-take]');
    if (selector) selector.onchange = () => show(Number(selector.value));
    keep.checked = result.keepTiming;
    const timing = el('[data-timing]', d);
    const warnings = el('[data-rewrite-check]', d);
    const accept = el<HTMLButtonElement>('[data-apply-rewrite]', d);
    const check = () => {
      accept.disabled = true;
      timing.textContent = '';
      result.keepTiming = keep.checked;
      result.words = { title: title.value, narration: words.value };
      const draft = wordingSchema.safeParse(result.words);
      if (!draft.success) {
        warnings.innerHTML = `<p class="notice block">${tr('Enter a valid heading and narration.', '请填写有效的标题与讲解。')}</p>`;
        return;
      }
      const { next, findings } = proposeChange(story, index, draft.data, keep.checked);
      const changed = draft.data.narration !== scene.narration;
      const same = !changed && draft.data.title === scene.title;
      keep.disabled = !changed;
      warnings.innerHTML =
        findings.map((f) => `<p class="notice ${f.level}">${esc(f[lang])}</p>`).join('') ||
        `<p class="hint">${same ? tr('No change to apply.', '文稿未变。') : tr('Check the meaning and the conditions against the source.', '请对照依据核实含义和适用条件。')}</p>`;
      timing.textContent =
        tr('After edit · ', '修改后 · ') +
        Number(next.scenes[index].seconds.toFixed(2)) +
        ' s' +
        (changed && ws.audioURL()
          ? tr(
              ' · Changing the narration detaches the film’s audio. Record or generate it again.',
              ' · 讲解变化后原片配音将停用，请重新配音。',
            )
          : '');
      if (findings.length)
        timing.textContent += tr(
          ' · Check ' + findings.length + ' note(s) below the text',
          ' · 请查看文稿下方的 ' + findings.length + ' 条提示',
        );
      if (same || findings.some((f) => f.level === 'block')) return;
      accept.disabled = false;
      return next;
    };
    title.oninput = words.oninput = keep.oninput = check;
    check();
    on(d, '[data-dismiss]', () => d.close());
    on(d, '[data-again]', draw);
    accept.onclick = () => {
      const next = check();
      if (!next || ws.story !== story) return;
      d.close();
      previous.delete(scene);
      ws.replace(next, label + ' · ' + details, result.usage, true);
      ws.index = index;
      ctx.show();
      toast(
        tr(
          'Scene updated. Compare to restore the previous draft.',
          '已更新这一镜，可在「对比」中恢复旧稿。',
        ),
      );
    };
  };
  draw();
}
