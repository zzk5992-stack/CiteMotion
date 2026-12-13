import { cropField, bindRegion } from './region.ts';
import { evidenceOf, tones, pageLink, parseStory } from '../core/story.ts';
import { estimateSeconds } from '../core/time.ts';
import { choices, comparable } from '../core/edit.ts';
import { audit } from '../core/grounding.ts';
import { describeArt, evidenceArt } from '../core/visuals.ts';
import { dataSentence } from '../core/recipes.ts';
import { palettes } from '../renderer/paint.ts';
import { el, esc, icon, lang, tr, modal, option, on, outside, toast } from './ui.ts';
import { type Context } from './drafting.ts';
import type { Player } from './player.ts';
import { failure } from './jobs.ts';
import { rewriteDialog } from './rewrite.ts';
import { compatibleShots } from '../core/selection.ts';
import { compareShots } from './selection.ts';

export function editPanel(box: HTMLElement, ctx: Context, player: Player, refresh: () => void) {
  const { ws } = ctx;
  const s = ws.story,
    i = ws.index,
    scene = s.scenes[i],
    source = evidenceOf(s, scene);
  const opts = choices(scene, s);
  const link = ws.sourcePage(source.page) ?? pageLink(s.paper, source.page);
  const suggestion = dataSentence(source, s.lang);
  box.innerHTML = `<div class="row-between editor-head"><h3>${tr('Scene ', '镜头 ')} ${String(i + 1).padStart(2, '0')}</h3>
 <div class="palette">${tones.map((key) => `<button style="--tone:${palettes[key].mid};--ink:${palettes[key].a}" title="${key}" aria-label="${key}" aria-pressed="${s.palette === key}" data-tone="${key}"></button>`).join('')}</div></div>
 <label>${tr('On-screen heading', '画面标题')}<input name="heading" maxlength="86" value="${esc(scene.title)}" required></label>
 <label>${tr('Narration & captions', '讲解与字幕')}<textarea name="narration" rows="4" maxlength="320" required>${esc(scene.narration)}</textarea></label>
 <div class="row-between narrow wrap"><button class="link" data-rewrite>${icon('pen', 13)} ${tr('Rewrite scene', '单镜改写')}</button>${suggestion ? `<button class="link" data-suggest>${tr('Suggest a data sentence', '预览数据表述')}</button>` : ''}<span class="grow"></span><span id="chars" class="mono muted"></span></div>
 <div class="pair row edit-params">
 <label>${tr('Visual', '画面')}<select name="visual">${opts.items.map((v, j) => option(String(j), describeArt(v, lang), String(opts.selected))).join('')}</select></label>
 <label>${tr('Seconds', '时长（秒）')}<input type="number" name="seconds" step="0.1" min="1.5" max="35" value="${Number(scene.seconds.toFixed(2))}"></label></div>
 ${cropField(ctx)}
 <div id="scene-issues"></div>
 <div class="reference"><div class="row-between"><span>${icon('book', 15)} ${source.kind === 'note' ? tr('Reading note', '读文笔记') : tr('Source excerpt', '依据原文')}</span>${link ? outside(link, tr('Open p. ' + source.page, '查看第 ' + source.page + ' 页')) : `<small>${esc(source.label)}</small>`}</div><p>${esc(source.text)}</p>
 <button data-replace class="link">${tr('Change excerpt', '更换依据')} ${icon('right', 14)}</button></div>
 <details class="meta-edit"><summary>${tr('Film title & scene order', '片名与镜头顺序')}</summary>
 <label>${tr('Film title', '短片标题')}<input maxlength="110" name="film" value="${esc(s.title)}"></label>
 <label>${tr('Label on video', '视频左上角名称')}<input maxlength="40" name="nickname" value="${esc(s.shortName)}"></label>
 <div class="row wrap repair-order">
 <button data-order="-1" class="bordered tiny" ${!i ? 'disabled' : ''}>${icon('back', 14)}${tr('Earlier', '前移')}</button>
 <button data-order="1" class="bordered tiny" ${i === s.scenes.length - 1 ? 'disabled' : ''}>${tr('Later', '后移')}${icon('right', 14)}</button>
 <button data-duplicate class="bordered tiny" ${s.scenes.length === 8 ? 'disabled' : ''}>${tr('Duplicate', '复制')}</button>
 <button data-remove class="bordered tiny" ${s.scenes.length <= 1 ? 'disabled' : ''}>${tr('Remove', '移除')}</button></div>
 </details>`;
  bindRegion(box, ctx);
  on(box, '[data-rewrite]', () => rewriteDialog(ctx));
  const notify = () => {
    const list = audit(s).filter((x) => x.scene === i || x.scene === -1);
    el('#chars', box).textContent = scene.narration.length + ' / 320';
    el('#scene-issues', box).innerHTML = list
      .map((x) => `<p class="notice ${x.level}">${esc(x[lang])}</p>`)
      .join('');
  };
  const textInput = (name: string, change: (value: string) => void) => {
    const input = el<HTMLInputElement | HTMLTextAreaElement>('[name=' + name + ']', box);
    const start = input.value;
    let valid = start;
    input.onfocus = () => player.pause();
    input.oninput = () => {
      const value = input.value.trim();
      if (!value || /[\x00-\x08\x0b-\x1f\u007f\u202a-\u202e\u2066-\u2069]/u.test(value)) {
        input.setAttribute('aria-invalid', 'true');
        return;
      }
      valid = value;
      input.removeAttribute('aria-invalid');
      change(value);
      ws.invalidate();
      refresh();
      notify();
    };
    input.onblur = () => {
      if (input.hasAttribute('aria-invalid')) {
        input.value = valid;
        input.removeAttribute('aria-invalid');
        toast(tr('Kept the last valid text.', '已保留上一次有效的文字。'));
      }
    };
  };
  const seconds = el<HTMLInputElement>('[name=seconds]', box);
  textInput('heading', (v) => (scene.title = v));
  textInput('narration', (v) => {
    scene.narration = v;
    if (!seconds.dataset.manual) {
      scene.seconds = estimateSeconds(v);
      seconds.value = String(scene.seconds);
    }
  });
  textInput('film', (v) => (s.title = v));
  textInput('nickname', (v) => (s.shortName = v));
  seconds.onchange = () => {
    const v = Number(seconds.value);
    if (v < 1.5 || v > 35 || !Number.isFinite(v)) {
      seconds.value = String(Number(scene.seconds.toFixed(2)));
      return;
    }
    seconds.dataset.manual = '1';
    scene.seconds = v;
    refresh();
  };
  const select = el<HTMLSelectElement>('select[name=visual]', box);
  select.onchange = () => {
    scene.art = opts.items[Number(select.value)];
    ws.invalidate();
    refresh();
    ctx.aside();
  };
  on(box, '[data-tone]', (b) => {
    s.palette = b.dataset.tone as typeof s.palette;
    box
      .querySelectorAll<HTMLElement>('[data-tone]')
      .forEach((n) => n.setAttribute('aria-pressed', String(n === b)));
    refresh();
  });
  on(box, '[data-suggest]', () => {
    if (!suggestion) return;
    player.pause();
    const d = modal(
      tr('Suggested phrasing', '建议表述'),
      `<p><strong>${esc(suggestion.title)}</strong></p><p>${esc(suggestion.narration)}</p><p class="hint">${tr('Built from the selected values. Check the surrounding context.', '根据选段中的数据整理，请检查上下文。')}</p><div class="modal-actions"><button class="dark" data-adopt>${tr('Apply to this scene', '应用到当前镜头')}</button></div>`,
    );
    on(d, '[data-adopt]', () => {
      d.close();
      s.scenes[i] = suggestion;
      ws.invalidate();
      ctx.show();
    });
  });
  on(box, '[data-replace]', () => {
    player.pause();
    const d = modal(
      tr('Choose a source for this scene', '更换当前镜头依据'),
      `<p class="hint">${tr('Changing evidence resets the visual. Check the words against the new source.', '更换依据会重置画面。请对照新选段核对讲解。')}</p>
   <div class="source-grid">${s.paper.evidence.map((e) => `<button class="pin ${e.id === source.id ? 'in' : ''}" data-eid="${e.id}"><span class="snippet"><b>${esc(e.label)}</b><span>${esc(e.text)}</span></span></button>`).join('')}</div>`,
      true,
    );
    on(d, '[data-eid]', (b) => {
      const e = s.paper.evidence.find((r) => r.id === Number(b.dataset.eid))!;
      if (e.id !== source.id) {
        scene.evidence = e.id;
        scene.art = evidenceArt(e);
        ws.invalidate();
        ctx.show();
      }
      d.close();
    });
  });
  on(box, '[data-order],[data-remove],[data-duplicate]', (b) => {
    try {
      const updated = structuredClone(s);
      let next = i;
      if (b.hasAttribute('data-remove')) {
        updated.scenes.splice(i, 1);
        next = Math.min(i, updated.scenes.length - 1);
      } else if (b.hasAttribute('data-duplicate')) {
        updated.scenes.splice(i + 1, 0, structuredClone(scene));
        next = i + 1;
      } else {
        next = i + Number(b.dataset.order);
        [updated.scenes[i], updated.scenes[next]] = [updated.scenes[next], updated.scenes[i]];
      }
      ws.replace(parseStory(updated), tr('Manual edit', '手动编辑'), undefined, true);
      ws.index = next;
      ctx.show();
    } catch (e) {
      failure(e);
    }
  });
  notify();
}
export function revisions(ctx: Context) {
  ctx.stop();
  const { ws } = ctx;
  const d = modal(
    tr('Compare drafts', '比较草稿'),
    `<p class="hint">${tr('This tab keeps up to six earlier drafts. New versions never replace the evidence checks.', '本标签页保留最近六个版本。只有讲解语言与各镜头依据都相同才会标为同材料。')}</p><div id="revisions"></div>`,
    true,
  );
  const draw = (choice: number) => {
    const { story, label } = ws.previous[choice];
    const current = ws.story;
    el('#revisions', d).innerHTML =
      `<select aria-label="${tr('Earlier drafts', '历史版本')}">${ws.previous.map((r, i) => option(String(i), r.story.shortName + ' · ' + r.label, String(choice))).join('')}</select>
  <p class="hint">${comparable(story, current) ? tr('Same excerpts and language', '同材料、同语言') : tr('Different excerpts or language', '材料或语言有差异')}</p>
  <div class="diff-head"><b>${tr('Earlier', '历史')} · ${esc(label)}</b><b>${tr('Current', '当前')} · ${esc(ws.label)}</b></div>
  <div class="diff">${Array.from(
    { length: Math.max(story.scenes.length, current.scenes.length) },
    (_, i) =>
      [story, current]
        .map((s) => {
          const scene = s.scenes[i];
          const blocked = audit(s).some((f) => f.scene === i && f.level === 'block');
          return scene
            ? `<div class="${blocked ? 'problem' : ''}"><b>${i + 1}. ${esc(scene.title)}</b><p>${esc(scene.narration)}</p></div>`
            : '<div>—</div>';
        })
        .join(''),
  ).join('')}</div>
  <div class="modal-actions wrap">${compatibleShots(current, story) ? `<button class="soft" data-select-shots>${tr('Choose scene by scene', '逐镜挑讲解')}</button>` : ''}<button class="dark" data-restore>${tr('Restore this draft', '切换到这个版本')}</button></div>`;
    const sel = el<HTMLSelectElement>('select', d);
    sel.onchange = () => draw(+sel.value);
    on(d, '[data-select-shots]', () => compareShots(ctx, choice));
    on(d, '[data-restore]', () => {
      ws.restore(choice);
      d.close();
      ctx.show();
    });
  };
  draw(0);
}
