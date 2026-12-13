import { compatibleShots, selectWording } from '../core/selection.ts';
import { evidenceOf } from '../core/story.ts';
import { audit } from '../core/grounding.ts';
import { audioSignature } from '../core/catalog.ts';
import { type Context } from './drafting.ts';
import { el, esc, lang, modal, on, tr, toast } from './ui.ts';

type Choice = 0 | 1 | 'tie';
export function compareShots(ctx: Context, revision: number, demo = false) {
  ctx.stop();
  const { ws } = ctx;
  const earlier = ws.previous[revision],
    current = ws.story;
  if (!earlier || !compatibleShots(current, earlier.story)) return;
  const drafts = [current, earlier.story];
  const names = [ws.label, earlier.label];
  // A separate coin flip per question. The author may know the prose already.
  const n = current.scenes.length;
  const flip = crypto.getRandomValues(new Uint8Array(n)).map((x) => x & 1);
  const decisions: (Choice | undefined)[] = Array(n).fill(undefined);
  const d = modal(tr('Choose the wording', '逐镜挑讲解'), '<div data-pairs></div>', true);
  d.classList.add('pick-takes');
  const body = el('[data-pairs]', d);
  const intro = demo
    ? tr(
        'Fictional data · Two saved runs of the same local model.',
        '虚构数据 · 同一本机模型的两组已保存结果。',
      )
    : '';
  function question(i: number) {
    const e = evidenceOf(current, current.scenes[i]);
    const choices = [flip[i], 1 - flip[i]];
    body.innerHTML = `<div class="blind-scroll">
      <p class="hint">${intro} ${tr('Read the evidence, then choose the more accurate explanation. The order varies by scene.', '先对照依据，再选更准确的讲法。每一镜随机排列，最后揭晓来源。')}</p>
      <div class="shot-source"><b>${tr('Scene ', '镜头 ')}${i + 1} / ${n} · ${esc(e.label)}</b><p>${esc(e.text)}</p></div>
      <div class="pair-options">${choices
        .map((which, side) => {
          const scene = drafts[which].scenes[i];
          return `<button data-version="${side}" aria-pressed="${decisions[i] === which}"><strong><span>${side ? 'B' : 'A'}</span>${esc(scene.title)}</strong><span>${esc(scene.narration)}</span></button>`;
        })
        .join('')}</div>
      <button data-version="tie" aria-pressed="${decisions[i] === 'tie'}">${tr('No preference · keep current', '难分高下，保留当前稿')}</button>
    </div>
    <div class="modal-actions">
     <button class="link" data-prior ${i === 0 ? 'disabled' : ''}>${tr('Back', '上一镜')}</button>
     <span class="grow"></span>
     <button class="dark" data-next ${decisions[i] === undefined ? 'disabled' : ''}>${i < n - 1 ? tr('Next scene', '下一镜') : tr('Reveal sources', '揭晓来源')}</button>
    </div>`;
    const next = el<HTMLButtonElement>('[data-next]', body);
    on(body, '[data-version]', (button) => {
      const selected = button.dataset.version!;
      decisions[i] = selected === 'tie' ? 'tie' : (choices[+selected] as 0 | 1);
      for (const b of body.querySelectorAll('[data-version]'))
        b.setAttribute('aria-pressed', String(button === b));
      next.disabled = false;
    });
    on(body, '[data-prior]', () => question(i - 1));
    next.onclick = () => (i + 1 === n ? reveal() : question(i + 1));
  }
  function reveal() {
    const picks = decisions.flatMap((value, i) => (value === 1 ? [i] : []));
    const selected = selectWording(current, earlier.story, picks);
    const issues = audit(selected);
    const changed = JSON.stringify(selected) !== JSON.stringify(current);
    const blocked = issues.some((f) => f.level === 'block' && picks.includes(f.scene));
    const detach = ws.audioURL() && audioSignature(current) !== audioSignature(selected);
    const count = (i: Choice) => decisions.filter((x) => x === i).length;
    body.innerHTML = `<div class="blind-scroll">
      <p class="hint">${tr('Your choices for this film. These counts measure preference, not correctness.', '这里统计你对这条片子的偏好，不能据此计算准确率。')}</p>
      <div class="tally">${names.map((name, i) => `<div><b>${count(i as 0 | 1)}</b><span>${esc(name)}</span></div>`).join('')}
       <div><b>${count('tie')}</b><span>${tr('No preference', '未区分')}</span></div></div>
      ${
        demo
          ? `<div class="shot-source"><b>${tr('Qwen3.5 9B · simulated bird calls', 'Qwen3.5 9B · 模拟鸟鸣')}</b>
        <p>${tr('In scene 3, the gain is over Moss. The supervised baseline is a tie. Watch for a stray Chinese word in the separate take. In scene 4, the comparison holds generally and at equal compute.', '第 3 镜的相对提升是和 Moss 比，另一组有监督基线与它持平。第 4 镜有“同等计算预算”和“通常”两个限定，逐镜版漏掉了后者。')}</p></div>`
          : ''
      }
      <div class="picked-scenes">${selected.scenes
        .map((scene, i) => {
          const answer = decisions[i];
          const side = answer === 'tie' ? '—' : answer === flip[i] ? 'A' : 'B';
          const source = answer === 1 ? 1 : 0;
          const flags = issues.filter((f) => f.scene === i);
          return `<article><button data-return="${i}" class="link">${tr('Compare again', '重选')}</button>
        <b>${i + 1} · ${side} · ${esc(names[source])}</b>
        <p>${esc(scene.title)} · ${esc(scene.narration)}</p>
        ${flags.map((f) => `<p class="notice ${f.level}">${esc(f[lang])}</p>`).join('')}</article>`;
        })
        .join('')}</div>
      </div>
      <p class="hint">${blocked ? tr('Change the selections with blocking findings before merging.', '请先重选有阻断问题的镜头。') : !changed ? tr('These choices keep the current wording.', '所选内容与当前讲解一致。') : tr('Keep current visuals and sources. Changed narration gets a new duration estimate.', '保留当前画面和依据。修改过的讲解会重新估算时长。')} ${detach ? tr('The voice track will be detached.', '原配音将停用。') : ''}</p>
      <div class="modal-actions">
        <button class="bordered" data-leave>${tr('Back to Studio', '回工作台')}</button>
        ${changed ? `<button class="dark" data-mix ${blocked ? 'disabled' : ''}>${tr('Use my picks', '采用我的选择')}</button>` : ''}
      </div>`;
    on(body, '[data-return]', (b) => question(Number(b.dataset.return)));
    on(body, '[data-leave]', () => d.close());
    on(body, '[data-mix]', () => {
      if (!changed || blocked || current !== ws.story) return;
      d.close();
      ws.replace(selected, tr('My picks', '逐镜选稿'), undefined, true);
      ctx.show();
      toast(tr('Check the combined narration in sequence.', '已合并，建议连播检查上下文。'));
    });
  }
  question(0);
}
