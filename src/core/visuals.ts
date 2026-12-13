import { patterns, type Pattern } from './patterns.ts';
import { artSchema } from './story.ts';
import { checkArt } from './grounding.ts';
import type { Art, ArtKind, Language, Evidence } from './story.ts';

const labels: Record<ArtKind, [string, string]> = {
  figure: ['Original PDF region', '原论文局部'],
  obstacles: ['Obstacle map', '障碍物地图'],
  tradeoff: ['Two competing goals', '两项权衡'],
  scores: ['Scores by dataset', '分数据集读数'],
  mechanism: ['Mechanism and purpose', '方法与目的'],
  change: ['Paired changes', '前后变化'],
  ablation: ['With and without', '有无模块对照'],
  paired: ['Paired values', '逐项配对'],
  range: ['Qualified range', '带限定的区间'],
  combine: ['Merge inputs', '多路合并'],
  freeze: ['Frozen vs trainable', '冻结与训练'],
  graph: ['Interaction graph', '交互图'],
  horizons: ['MSE by condition', '不同条件的 MSE 降幅'],
  passage: ['Read the source', '原文聚焦'],
  metric: ['One number', '关键数字'],
  timeline: ['Observation & forecast', '观测与预测'],
  flow: ['Method sequence', '步骤拆解'],
  compare: ['Matched comparison', '同条件对照'],
  routes: ['Pick a path', '轨迹选择'],
  windows: ['Sliding windows', '滑动窗口'],
  noise: ['Add noise', '图像加噪'],
};
export function artName(kind: ArtKind, lang: Language) {
  return labels[kind][lang === 'zh' ? 1 : 0];
}
export function describeArt(art: Art, lang: Language) {
  const name = artName(art.kind, lang);
  switch (art.kind) {
    case 'metric':
      return name + ' · ' + art.value + (art.unit ?? '');
    case 'compare':
      return name + ' · ' + art.metric;
    case 'routes':
      return (
        name +
        ' · ' +
        (art.reveal ? (lang === 'zh' ? '揭晓' : 'Reveal') : lang === 'zh' ? '猜测' : 'Guess')
      );
    case 'noise':
      return name + ' · ' + (art.to > art.from ? '＋' : '−');
    case 'timeline':
      return name + ' · ' + art.observed + ' + ' + art.forecast + ' ' + art.unit;
    case 'windows':
      return name + ' · ' + art.length + ' / ' + art.size + ' / ' + art.stride;
    case 'flow':
      return name + ' · ' + art.steps[0];
    default:
      return name;
  }
}

/** A caption that the reader has selected carries its exact PDF region. */
export function evidenceArt(e: Evidence): Art {
  return e.figure ? { kind: 'figure', region: e.figure } : visualOptions(e.text)[0];
}
/** Only local parsing selects a preset, number or label to render. */
export function visualOptions(text: string): Art[] {
  const choices: Art[] = [];
  const s = text.normalize('NFKC').replace(/(\d)\s+%/g, '$1%');
  const add = (art: Art) => {
    if (!artSchema.safeParse(art).success) return;
    let valid = true;
    checkArt(art, text, () => {
      valid = false;
    });
    if (valid && !choices.some((x) => JSON.stringify(x) === JSON.stringify(art))) choices.push(art);
  };
  if (/\bmse\b/i.test(s)) add({ kind: 'horizons' });
  for (const k of Object.keys(patterns) as Pattern[]) if (patterns[k](s)) add({ kind: k });
  const v = '([0-9]+(?:[.][0-9]+)?)';
  const history = s.match(
    new RegExp(
      '(?:observ(?:e|ing|ation|ed)|history|past|input|观测|观察|历史|输入).{0,35}?' +
        v +
        '\\s*(seconds?|secs?|steps|frames|ms|min|s|秒|步|帧)',
      'i',
    ),
  );
  if (history) {
    const tail = s.slice(history.index! + history[0].length);
    const future = tail.match(
      new RegExp(
        '(?:predict|forecast|horizon|future|预测|未来).{0,32}?' +
          v +
          '\\s*(seconds?|secs?|steps|frames|ms|min|s|秒|步|帧)',
        'i',
      ),
    );
    const canonical = (unit: string) => (/^s(ec|econd)?s?$/i.test(unit) ? 's' : unit.toLowerCase());
    if (future && canonical(future[2]) === canonical(history[2]))
      add({
        kind: 'timeline',
        observed: history[1],
        forecast: future[1],
        unit: canonical(history[2]) as 's',
      });
  }
  const size =
    /(?:patch (?:length|size)|window (?:size|length)|窗口长度|窗口大小|片段长度|分段长度)[^0-9]{0,14}(\d{1,3})/i.exec(
      s,
    );
  const stride = /(?:stride|步长)[^0-9]{0,12}(\d{1,3})/i.exec(s);
  const length =
    /(?:look.?back|history length|sequence length|input length|length L|历史长度|输入长度|序列长度|\bL\s*=)[^0-9]{0,25}(\d{1,4})/i.exec(
      s,
    ) ?? /(\d{2,4})\s*(?:time points|time steps|points|samples|个点|个时间点)/i.exec(s);
  if (
    size &&
    stride &&
    length &&
    Number(size[1]) >= 2 &&
    Number(stride[1]) > 0 &&
    Number(length[1]) >= 4 &&
    /pad|填充|补齐/i.test(s)
  ) {
    add({
      kind: 'windows',
      length: Number(length[1]),
      size: Number(size[1]),
      stride: Number(stride[1]),
      pad: !/(?:without|no) padding|不补齐|不填充/i.test(s),
    });
  }
  const paths =
    /(?:sample|generat|candidate|draw|采样|生成|预测|给出)[^0-9]{0,18}(\d{1,2})[^.;。]{0,24}(?:trajector|paths?|routes?|轨迹|路径|路线)/i.exec(
      s,
    );
  if (paths && +paths[1] > 1 && +paths[1] <= 32) {
    add({ kind: 'routes', count: +paths[1], reveal: false });
    if (/ground.?truth|best of|真实|真值|最优/i.test(s))
      add({ kind: 'routes', count: +paths[1], reveal: true });
  }
  if (/gaussian noise|高斯噪声/i.test(s) && /diffusion|forward|扩散|前向/i.test(s)) {
    add({ kind: 'noise', from: 0, to: 0.99 });
  }
  // A narrow, explicit comparison grammar avoids guessing the units of a table.
  // Example: "On Run A, mean latency: Atlas 95 ms; Luna 72 ms."
  const head =
    /(?:^|[。.!?]\s*)(?:On |For |In |在)([^,:，：;。]{2,75})[,，]\s*([^,:，：;。]{2,45})[:：]\s*([^。!?]+)/i.exec(
      s,
    );
  if (head) {
    const pairs = [
      ...head[3].matchAll(
        /(?:^|[;；,，])\s*([A-Za-z\u3400-\u9fff][\w\-/. \u3400-\u9fff]{0,36}?)\s*(?:is |was |为|=|:| )\s*(\d+(?:\.\d+)?)\s*(%|ms|s|fps|kg|GB|MB|mm|m|points|秒|米|毫秒|分)(?![a-z])/gi,
      ),
    ];
    if (pairs.length >= 2 && pairs.length <= 4 && pairs.every((p) => p[3] === pairs[0][3])) {
      add({
        kind: 'compare',
        metric: head[2].trim(),
        context: head[1].trim(),
        unit: pairs[0][3],
        rows: pairs.map((m) => ({ label: m[1].trim(), value: m[2] })),
      });
    }
  }
  const flow = s.split(/[。;；!?]|[.](?:\s+|$)/).find((line) => /→|->/.test(line));
  if (flow) {
    const steps = flow.split(/→|->/).map((x) => x.trim().replace(/^.*[:：]\s*/, ''));
    if (
      steps.length >= 2 &&
      steps.length <= 4 &&
      steps.every(
        (x) =>
          x.length > 0 && x.length <= 35 && /[a-z]{2}|[\u3400-\u9fff]{2}/i.test(x) && !/[±⟂≤≥]/.test(x),
      )
    )
      add({ kind: 'flow', steps });
  }
  const sequence =
    /(?:\bfirst[,:]? |步骤[:：]|首先[，,:]?)([^,;，；。]{2,35})[,;，；]\s*(?:then |next[,:]? |然后|再|接着)([^,.，。;；]{2,35})(?:[,;，；]\s*(?:finally[,:]? |最后)([^,.，。;；]{2,35}))?[.。]/i.exec(
      s,
    );
  if (sequence)
    add({
      kind: 'flow',
      steps: sequence
        .slice(1)
        .filter(Boolean)
        .map((x) => x.trim()),
    });
  const values = [
    ...s.matchAll(
      /(?<![a-z\d.+-])(\d{1,9}(?:\.\d{1,6})?)\s*(%|ms|seconds?|secs?|steps|frames|fps|GHz|GB|MB|minutes?|km|mm|meters?|m|s|秒|米|毫秒|帧|步)(?![a-z\d])/gi,
    ),
  ];
  for (const value of values.slice(0, 4))
    if (!['M', 'S', 'MS'].includes(value[2])) add({ kind: 'metric', value: value[1], unit: value[2] });
  const first = values.find((x) => text.includes(x[0]))?.[0];
  add(first ? { kind: 'passage', focus: first } : { kind: 'passage' });
  return choices;
}
