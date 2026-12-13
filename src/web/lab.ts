import { type Story, type Art, evidenceOf } from '../core/story.ts';
import { patchCount, scopes } from '../core/grounding.ts';
import { clamp } from '../core/time.ts';
import { hits } from '../renderer/models.ts';
import { routeRanking } from '../renderer/routes.ts';
import { tr, el, on, esc, icon } from './ui.ts';
import type { Player } from './player.ts';
import { figureImage } from '../core/figures.ts';
import { lensControl } from './lens.ts';

export function tryIt(host: HTMLElement, story: Story, index: number, player: Player, curated = false) {
  const scene = story.scenes[index],
    art = scene.art;
  const e = evidenceOf(story, scene);
  const zh = tr;
  const choices = (items: string[]) =>
    `<div class="choices">${items.map((item, i) => `<button data-choice="${i}">${esc(item)}</button>`).join('')}</div>`;
  const range = (name: string, min: number, max: number, value: number) =>
    `<label class="range"><span>${name} <output></output></span><input type="range" min="${min}" max="${max}" value="${value}"></label>`;
  const quiz = (question: string, answers: string[], correct: number, answer: string) => {
    wrap(
      question,
      choices(answers),
      zh('Pick an answer, then check the source.', '选出答案，再回到依据核对。'),
      true,
    );
    on(host, '[data-choice]', (n) => {
      player.pause();
      const idx = Number(n.dataset.choice);
      select(idx);
      report((idx === correct ? zh('Yes. ', '答对了。') : zh('Look again. ', '再想一想。')) + answer);
    });
  };
  const wrap = (title: string, content: string, tip: string, question = false) => {
    host.hidden = false;
    host.innerHTML = `<div class="lab-label">${icon(question ? 'check' : 'cursor', 16)} <span>${question ? zh('Quick check', '试着回答') : zh('Try it', '动手试试')}</span><button class="link" data-reset>${icon('reset', 13)}${zh('Reset', '复原')}</button></div>
   <h3>${esc(title)}</h3>${content}<p class="lab-tip" aria-live="polite">${esc(tip)}</p>`;
    on(host, '[data-reset]', () => player.restore());
  };
  const report = (text: string) => (el('.lab-tip', host).textContent = text);
  const select = (idx: number) =>
    host.querySelectorAll<HTMLElement>('[data-choice]').forEach((button, i) => {
      button.classList.toggle('picked', idx === i);
      button.setAttribute('aria-pressed', String(i === idx));
    });
  const slider = () => el<HTMLInputElement>('input[type=range]', host);
  const out = (t: string) => (el('output', host).textContent = t);
  host.hidden = true;
  host.innerHTML = '';
  switch (art.kind) {
    case 'figure': {
      const page = figureImage(story, scene, player.frames);
      if (!page) break;
      wrap(
        zh('Inspect the original figure', '放大查看原图'),
        '<div data-lens></div>',
        zh(
          'Tap or drag in the overview. The film pauses so you can read the details.',
          '点按缩略图或拖动选区，暂停放大。播放时恢复原镜头。',
        ),
      );
      lensControl(el('[data-lens]', host), page, art.region, { x: 0.5, y: 0.5, zoom: 1 }, (lens) =>
        player.try({ lens }),
      );
      break;
    }
    case 'routes': {
      const n = art.count,
        best = routeRanking(n)[0];
      let pick: number | undefined;
      const left = Math.max(1, Math.round(n * 0.3)),
        dir = (idx: number) => (idx < left ? 0 : idx >= n - left ? 2 : 1);
      const labels = zh(['Left', 'Straight', 'Right'].join('|'), '左转|直走|右转').split('|');
      const suggested = [Math.floor((left - 1) / 2), Math.floor((n - 1) / 2), n - Math.ceil(left / 2)];
      const exact = n < 4;
      wrap(
        zh('Which way will they go?', '先猜猜，行人会往哪走？'),
        (exact ? '' : choices(labels)) +
          `<div class="mini-row"><label>${zh('Path', '轨迹')} <output>—</output></label><input aria-label="${zh('Choose a path', '选择一条轨迹')}" type="range" min="1" max="${n}" value="${Math.ceil(n / 2)}"><button class="dark tiny" data-reveal>${zh('Reveal', '揭晓')} ${icon('arrow', 14)}</button></div>`,
        zh(
          'Simulated paths. Choose before seeing the future.',
          '路线为模拟示意。先选一条，再对照真实走向。',
        ),
      );
      const choose = (i: number) => {
        pick = clamp(i, 0, n - 1);
        select(dir(pick));
        slider().value = String(pick + 1);
        out('#' + (pick + 1));
        player.try({ route: { selected: pick, reveal: false } });
        report(zh('Adjust the slider to choose a specific path.', '拖动滑块精确选路，再点揭晓。'));
      };
      on(host, '[data-choice]', (node) => choose(suggested[Number(node.dataset.choice)]));
      slider().oninput = () => choose(Number(slider().value) - 1);
      on(host, '[data-reveal]', () => {
        player.try({ route: { selected: pick, reveal: true } });
        const before =
          pick == null
            ? ''
            : zh(
                'Your pick ranked ' + (routeRanking(n).indexOf(pick) + 1) + ' of ' + n + '. ',
                '你选的路线排第 ' + (routeRanking(n).indexOf(pick) + 1) + '。',
              );
        report(
          before +
            zh(
              'Path #' + (best + 1) + ' is closest across 12 points. We needed the future to rank it.',
              '对照未来 12 个点，#' + (best + 1) + ' 的平均距离最小。提前选路时看不到这些答案。',
            ),
        );
      });
      break;
    }
    case 'windows': {
      wrap(
        zh('How many patches fit?', '能切出多少个窗口？'),
        range(zh('Stride', '步长'), 1, art.size, art.stride) +
          `<label class="toggle-line"><input type="checkbox" ${art.pad ? 'checked' : ''}>${zh('Pad the last value by one stride', '在末尾补一个步长')}</label>`,
        zh('Change the overlap while keeping the input fixed.', '固定输入长度，看看重叠改变了什么。'),
      );
      const pad = el<HTMLInputElement>('[type=checkbox]', host);
      out(String(art.stride));
      host.oninput = () => {
        const step = +slider().value,
          amount = patchCount(art.length, art.size, step, pad.checked);
        out(String(step));
        player.try({ stride: step, pad: pad.checked });
        report(
          zh(
            amount +
              ' patches for ' +
              art.length +
              ' points. The window length stays at ' +
              art.size +
              '.',
            '输入 ' +
              art.length +
              ' 个点，窗口长度固定为 ' +
              art.size +
              '。当前得到 ' +
              amount +
              ' 个窗口。',
          ),
        );
      };
      break;
    }
    case 'noise': {
      wrap(
        zh('Can you recover the mountain?', '能把山找回来吗？'),
        range(zh('Noise weight', '噪声占比'), 0, 100, 0),
        zh(
          'Drag both ways. The slider retains the clean image.',
          '来回拖动。滑块一直保留着干净的原图。',
        ),
      );
      out('0%');
      slider().oninput = () => {
        const n = +slider().value;
        out(n + '%');
        player.try({ noise: n / 100 });
      };
      break;
    }
    case 'obstacles': {
      wrap(
        zh('Can the path clear the wall?', '这条路线能绕开墙吗？'),
        range(zh('Bend the path', '调整弯曲程度'), -100, 100, 0),
        zh('The map tests geometric overlap in this example.', '试着让预测轨迹绕开示意图里的障碍物。'),
      );
      slider().oninput = () => {
        const bend = Number(slider().value) / 100;
        player.try({ bend });
        out(hits(bend) < 0 ? zh('Clear', '无冲突') : zh('Collision', '发生冲突'));
      };
      break;
    }
    case 'timeline': {
      const ratio = +art.observed / (+art.observed + +art.forecast);
      wrap(
        zh('When does prediction begin?', '预测从哪里开始？'),
        range(zh('Move the clock', '移动时间点'), 0, 100, 0),
        zh('The solid line marks the observation boundary.', '图中的竖线是观测边界。'),
      );
      slider().oninput = () => {
        const x = +slider().value / 100;
        out(x <= ratio ? zh('Observed', '观测') : zh('Forecast', '预测'));
        player.try({ time: x });
      };
      break;
    }
    case 'tradeoff': {
      wrap(
        zh('Shift the emphasis', '试着改变侧重点'),
        range(zh('Emphasis', '侧重'), -100, 100, 0),
        zh(
          'A conceptual balance, with no estimated effect sizes.',
          '天平只示意取舍关系，不能据此推算变化幅度。',
        ),
      );
      slider().oninput = () => player.try({ balance: +slider().value / 100 });
      break;
    }
    default: {
      const test = curated && questionFor(story, art, index, e.text);
      if (test) quiz(...test);
    }
  }
}

type Question = [string, string[], number, string];
function questionFor(story: Story, art: Art, index: number, source: string): Question | undefined {
  const name = story.paper.arxiv;
  if (art.kind === 'horizons') {
    const vals = scopes(source);
    if (vals.length <= 4 && vals.length > 1) {
      const max = Math.max(...vals.map(([v]) => parseFloat(v)));
      const idx = vals.findIndex(([v]) => parseFloat(v) === max);
      if (vals.filter(([v]) => parseFloat(v) === max).length === 1)
        return [
          tr('Where is the largest MSE reduction?', '哪个条件的均方误差降幅最大？'),
          vals.map((r) => r[1]),
          idx,
          tr(
            'At ' + vals[idx][1] + ', it was ' + vals[idx][0] + '.',
            '在 ' + vals[idx][1] + ' 时为 ' + vals[idx][0] + '。',
          ),
        ];
    }
  }
  if (art.kind === 'freeze')
    return [
      tr('Which part learns?', '哪部分需要训练？'),
      [tr('Base weights', '预训练权重'), tr('Low-rank factors', '低秩矩阵')],
      1,
      tr('The base weights stay fixed.', '预训练权重保持固定。'),
    ];
  if (name === '2012.07436v3' && index === 0)
    return [
      tr('What does 720 refer to?', '这里的 720 指什么？'),
      [tr('Samples', '样本数'), tr('Horizon', '预测长度'), tr('Layers', '层数')],
      1,
      tr('Each reduction is tied to a forecast horizon.', '每个降幅对应一个预测长度。'),
    ];
  if (name === '1803.10892v1' && art.kind === 'compare')
    return [
      tr('When could we pick the closest?', '什么时候能选出最接近的路线？'),
      [tr('Before the turn', '拐弯前'), tr('After observing', '看完真实路线后')],
      1,
      tr('The closest path depends on the true outcome.', '只有对照真值才能判断哪条最接近。'),
    ];
  if (art.kind === 'ablation' && name === '2001.03093v5')
    return [
      tr('Who is counted here?', '这里统计了哪些人？'),
      [tr('Everyone', '全部行人'), tr('A subset', '特定子集')],
      index === 2 ? 0 : 1,
      tr(
        'Read the group definition before comparing percentages.',
        '比较百分比之前，先核对样本的筛选条件。',
      ),
    ];
}
