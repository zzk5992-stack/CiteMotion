import { auditScene, scopes } from './grounding.ts';
import { estimateSeconds } from './time.ts';
import { visualOptions } from './visuals.ts';
import type { Evidence, Language, Scene } from './story.ts';

/** Optional editorial replacements for unambiguous, structured evidence.
 * The editor shows the proposed words before the user applies them.
 */
export function dataSentence(e: Evidence, lang: Language): Scene | undefined {
  const zh = lang === 'zh';
  const art = visualOptions(e.text)[0];
  let title: string, narration: string;
  switch (art.kind) {
    case 'horizons': {
      const pairs = scopes(e.text);
      const controls = /outperforms?\s+([\w,\- ]{1,68})\s+on MSE/i.exec(e.text)?.[1];
      const mean = /average|mean reduction/i.test(e.text);
      title = zh ? '各条件下的 MSE 降幅' : 'MSE reduction by condition';
      if (zh)
        narration =
          (controls ? '相对 ' + controls + '，' : '') +
          '文中报告的均方误差' +
          (mean ? '平均' : '') +
          '降幅为，' +
          pairs.map(([p, h]) => h + ' 时为 ' + p).join('，') +
          '。';
      else
        narration =
          (controls ? 'Against ' + controls + ', the' : 'The') +
          ' reported ' +
          (mean ? 'average ' : '') +
          'MSE reductions are ' +
          pairs.map(([p, h]) => p + ' at ' + h).join(', ') +
          '.';
      break;
    }
    case 'timeline':
      title = zh ? '先观察，再预测' : 'Where does prediction begin?';
      narration = zh
        ? '这组设置中，先观察 ' +
          art.observed +
          ' ' +
          art.unit +
          '，再预测接下来的 ' +
          art.forecast +
          ' ' +
          art.unit +
          '。'
        : 'In this setting, the observation covers ' +
          art.observed +
          ' ' +
          art.unit +
          '. The prediction covers the next ' +
          art.forecast +
          ' ' +
          art.unit +
          '.';
      break;
    case 'compare':
      title = art.metric;
      narration =
        art.context +
        (zh ? '，' : ' · ') +
        art.metric +
        (zh ? '，' : ' — ') +
        art.rows
          .map((row) => row.label + (zh ? ' 为 ' : ' ') + row.value + ' ' + art.unit)
          .join(zh ? '，' : ', ') +
        (zh ? '。' : '.');
      break;
    case 'windows':
      title = zh ? '窗口如何滑动？' : 'How do the windows move?';
      narration = zh
        ? '对 ' + art.length + ' 个点，设置窗口长度 ' + art.size + '，步长 ' + art.stride + '。'
        : 'Take ' +
          art.length +
          ' points, a window length of ' +
          art.size +
          ', and a stride of ' +
          art.stride +
          '.';
      break;
    case 'flow':
      title = zh ? '步骤顺序' : 'Method sequence';
      narration = art.steps.join(zh ? '，然后是' : ', then ') + (zh ? '。' : '.');
      break;
    default:
      return;
  }
  const candidate = { title, narration, seconds: estimateSeconds(narration), art, evidence: e.id };
  return narration.length <= 320 && !auditScene(candidate, e).some((x) => x.level === 'block')
    ? candidate
    : undefined;
}
