import { patterns } from './patterns.ts';
import type { Art, Evidence, Scene, Story } from './story.ts';

export type Finding = {
  scene: number;
  level: 'block' | 'review';
  code: string;
  en: string;
  zh: string;
};
const normalize = (s: string) =>
  s
    .normalize('NFKC')
    .replace(/−/g, '-')
    .replace(/(?<=\d),(?=\d{3}(?:\D|$))/g, '')
    .replace(/\s+%/g, '%')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
function chinesePercentages(s: string) {
  return s.replace(
    /百分之([零〇一二两三四五六七八九十百千万亿]+)(?:点([零〇一二三四五六七八九]+))?/g,
    (original, integer: string, decimal?: string) => {
      const digits = (ch: string) =>
        '零一二三四五六七八九'.indexOf(ch.replace('两', '二').replace('〇', '零'));
      let total = 0,
        part = 0;
      for (const c of integer) {
        const d = digits(c);
        if (d >= 0) {
          part = part * 10 + d;
          continue;
        }
        const unit = ({ 十: 10, 百: 100, 千: 1000 } as Record<string, number>)[c];
        if (!unit) return original;
        total += (part || 1) * unit;
        part = 0;
      }
      return (
        String(total + part) + (decimal ? '.' + Array.from(decimal).map(digits).join('') : '') + '%'
      );
    },
  );
}
export function numberTokens(s: string) {
  return [
    ...chinesePercentages(normalize(s)).matchAll(
      /(?<![\d.])(?:[+-](?=\d))?\d+(?:\.\d+)?(?:e[+-]?\d+)?%?/g,
    ),
  ].map((m) => m[0]);
}
function hasNumber(source: string, value: string) {
  return numberTokens(source).includes(normalize(value));
}
function hasLiteral(source: string, value: string) {
  return normalize(source).includes(normalize(value));
}
export function patchCount(length: number, size: number, stride: number, pad: boolean) {
  return Math.floor((length - size) / stride) + 1 + Number(pad);
}
export function scopes(source: string) {
  return [
    ...normalize(source).matchAll(/(\d+(?:\.\d+)?%)\s*\(\s*(?:at|horizon[=:]?)\s*(\d+)\s*\)/g),
  ].map((m) => [m[1], m[2]]);
}

type Warn = (code: string, en: string, zh: string, level?: Finding['level']) => void;

const escapeRE = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function sourceCaseConflict(source: string, v: string) {
  return source.includes(v + 'M') && !source.includes(v + 'm');
}
function exactValue(s: string, value: string, unit: string) {
  const normalized = normalize(unit);
  if (unit === 'M' || (unit === 'm' && sourceCaseConflict(s, value))) return false;
  const u =
    normalized === 's'
      ? '(?:s|seconds?|secs?)'
      : normalized === 'min'
        ? '(?:min|minutes?)'
        : normalized === 'ms'
          ? '(?:ms|milliseconds?)'
          : normalized === 'm'
            ? '(?:m|met(?:er|re)s?)'
            : escapeRE(normalized);
  return new RegExp(
    '(?<![\\d.\\-+])' + escapeRE(value) + '\\s*' + u + '(?![a-z0-9]|\\.\\d|%)',
    'i',
  ).test(normalize(s));
}

// Labels and numbers must occur together, before the next label. This rejects
// switching the values of A and B even when every number appears on the page.
function checkComparison(art: Extract<Art, { kind: 'compare' }>, s: string, issue: Warn) {
  const source = normalize(s);
  const normalized = art.rows.map((row) => normalize(row.label));
  const unique = new Set(normalized);
  const matches = normalized.map((label) => [
    ...source.matchAll(new RegExp('(?<![a-z0-9])' + escapeRE(label) + '(?![a-z0-9])', 'g')),
  ]);
  if (unique.size !== normalized.length || matches.some((list) => list.length !== 1)) {
    issue(
      'compare-labels',
      'Each comparison label must occur once in this passage.',
      '每个对照标签必须在同一段中唯一出现。',
    );
    return;
  }
  const starts = matches.map((ms) => ms[0].index!);
  art.rows.forEach((row, i) => {
    const from = starts[i] + normalized[i].length;
    const to = Math.min(...starts.filter((start) => start >= from), source.length, from + 65);
    const context = source.slice(from, to).split(/[;。；]/u, 1)[0];
    if (
      (art.unit === 'm' && sourceCaseConflict(s, row.value)) ||
      !exactValue(context, row.value, art.unit) ||
      numberTokens(context)[0] !== row.value + (art.unit === '%' ? '%' : '')
    ) {
      issue(
        'compare-pair',
        'Check the label, value and unit for ' + row.label + '.',
        '请核对 ' + row.label + ' 绑定的数值和单位。',
      );
    }
  });
  if (!hasLiteral(source, art.context) || !hasLiteral(source, art.metric))
    issue(
      'compare-scope',
      'Metric and comparison context must be copied from this passage.',
      '指标和比较条件必须摘自这一段。',
    );
  if (!art.rows.some((row) => Number(row.value) > 0))
    issue(
      'compare-scale',
      'At least one value must be positive for a bar chart.',
      '条形图至少需要一个正数。',
    );
}
export function checkArt(art: Art, source: string, issue: Warn) {
  const need = (s: string | number) => {
    if (!hasNumber(source, String(s)))
      issue('visual-number', 'Animation value absent from the excerpt: ' + s, '原文缺少动画参数 ' + s);
  };
  switch (art.kind) {
    case 'figure':
      break;
    case 'obstacles':
    case 'tradeoff':
    case 'scores':
    case 'mechanism':
    case 'change':
    case 'ablation':
    case 'paired':
    case 'range':
    case 'combine':
    case 'freeze':
    case 'graph':
      if (!patterns[art.kind](source))
        issue(
          'pattern',
          'This excerpt does not match the required diagram.',
          '所选证据无法支撑这一图形。',
        );
      break;
    case 'horizons': {
      const rows = scopes(source);
      if (
        rows.length < 2 ||
        rows.length > 5 ||
        new Set(rows.map((row) => row[1])).size !== rows.length ||
        rows.some(([v, h]) => v.length > 9 || h.length > 6) ||
        !rows.some(([v]) => parseFloat(v) > 0) ||
        !/\bMSE\b/i.test(source) ||
        !/decreas|reduc/i.test(source)
      ) {
        issue(
          'horizons',
          'Require 2–5 distinct conditions with explicit MSE decreases.',
          '需有 2 至 5 组不同条件，且原文须明确 MSE 的降幅。',
        );
      }
      break;
    }
    case 'metric':
      if (art.unit ? !exactValue(source, art.value, art.unit) : !hasNumber(source, art.value))
        issue(
          'metric',
          'This number and unit must appear together.',
          '此数字和单位在原文中没有成对出现。',
        );
      break;
    case 'timeline': {
      const q = normalize(source);
      const parts = [art.observed, art.forecast];
      const a = q.indexOf(art.observed),
        b = q.indexOf(art.forecast, a + art.observed.length);
      if (
        a < 0 ||
        b < 0 ||
        !exactValue(q.slice(0, b), art.observed, art.unit) ||
        !exactValue(q.slice(b), art.forecast, art.unit) ||
        parts.some((v) => Number(v) <= 0) ||
        !/(observ|histor|past|input|观测|观察|历史|输入)/i.test(q.slice(0, b)) ||
        !/(predict|forecas|future|horizon|预测|未来)/i.test(q.slice(a))
      ) {
        issue(
          'timeline',
          'Require a positive observation span followed by a forecast span in the same unit.',
          '请在同一段中先标明观测长度，再标明同单位的预测长度。',
        );
      }
      break;
    }
    case 'windows': {
      [art.length, art.size, art.stride].forEach(need);
      if (
        art.size > art.length ||
        art.stride > art.size ||
        !/(?:patch|window|窗口|分段|切片)/i.test(source) ||
        (art.pad && !/pad|补齐|填充/i.test(source))
      ) {
        issue(
          'windows',
          'Check the window length, stride and padding rule.',
          '检查窗口、步长和补齐规则。',
        );
      }
      break;
    }
    case 'routes':
      need(art.count);
      if (!/trajector|paths?|routes?|轨迹|路径|路线/i.test(source))
        issue('routes', 'Use a trajectory sampling passage.', '需要描述轨迹采样的原文。');
      break;
    case 'noise':
      if (!/noise|gaussian|噪声|高斯/i.test(source))
        issue('noise', 'This illustration needs evidence about noise.', '该示意图需要有关噪声的原文。');
      break;
    case 'flow': {
      let pos = 0;
      for (const step of art.steps) {
        const i = normalize(source).indexOf(normalize(step), pos);
        if (i < 0) {
          issue('flow', 'Steps must occur in order in this passage.', '各步骤须按顺序出现在原文。');
          break;
        }
        pos = i + normalize(step).length;
      }
      break;
    }
    case 'compare':
      checkComparison(art, source, issue);
      break;
    case 'passage':
      if (art.focus && !hasLiteral(source, art.focus))
        issue('focus', 'Focus text is missing from the source.', '高亮内容不在该段原文中。');
  }
}
// Two narrow patterns that can tempt a writer into a stronger claim.
// A second result in the same excerpt can have a different baseline.
export function comparisonLimit(s: string) {
  if (
    /\bmatch(?:es|ing|ed)? (?:the )?(?:performance|accuracy|score|results?) (?:of|achieved by)\b|\bon (?:a )?par with\b|\bperforms? comparably to\b|持平|表现相当|性能相当/i.test(
      s,
    )
  )
    return 'tie';
  if (
    /\b(?:works?|performs?|worked|performed) well\b.{0,55}\bcompared (?:with|to)\b|(?:对比|相比|比较).{0,28}表现良好/i.test(
      s,
    )
  )
    return 'positive';
}
function compareWording(source: string, scene: Scene, issue: Warn) {
  const limit = comparisonLimit(source);
  if (!limit) return;
  if (limit === 'tie') {
    const gain =
      /(\d+(?:\.\d+)?%) relative (?:gain|improvement|increase|reduction) (?:over|against|from|versus)\b/.exec(
        source,
      );
    const words = normalize(scene.title + ' ' + scene.narration);
    if (
      gain &&
      numberTokens(words).includes(gain[1]) &&
      !/\bover\b|\bagainst\b|relative to|versus|\bvs\.?\s|compared (?:to|with)|相较|相比|相对(?:于|以往|此前|先前|基线|之前|[ ]*[a-z])|[比较].{1,25}(?:提升|提高|增长|降低|增加|进步|减少)/.test(
        words,
      )
    )
      issue(
        'gain-baseline',
        'Name the baseline for the relative gain. Another comparison in the excerpt is a tie.',
        '请说明相对变化以谁为基线。原文另有一组持平的比较。',
        'review',
      );
  }
  const stronger =
    /\b(?:outperform(?:s|ed|ing)?|beats?|surpass(?:es|ed|ing)?|better than|superior to|exceeds?)\b|优于|超越|胜过|超过了|击败|更胜一筹/;
  const claims = [scene.title, scene.narration]
    .flatMap((v) => normalize(v).split(/(?<=[.!?。！？])\s*(?!\d)/))
    .filter((v) => stronger.test(v) && !source.includes(v));
  if (!claims.length) return;
  const ambiguous =
    stronger.test(source) ||
    /improv|higher|faster|lower|better|gains? over|提升|进步|提高|改善|更好/.test(source);
  const hedged = claims.every((v) =>
    /[?？]|\b(?:not|never|doesn['’]t|cannot|can't|unclear|whether|might|could)\b|不代表|不意味|并非|尚未|不能|无法|没有|未必|是否|能否|没有证据|不一定|不优于/.test(
      v,
    ),
  );
  issue(
    'comparison-strength',
    limit === 'tie'
      ? 'Matching performance does not show a win. Check the comparator in both the heading and the narration.'
      : 'Doing well in a comparison does not establish superiority. Verify the heading and narration.',
    limit === 'tie'
      ? '“表现相当”不能直接改成“胜出”。请分别核对标题和讲解的比较对象。'
      : '“比较中表现良好”不足以说明“优于其他方法”。请同时核对标题和讲解。',
    ambiguous || hedged ? 'review' : 'block',
  );
}

export function auditScene(
  scene: Scene,
  source: Evidence | undefined,
  index = 0,
  lang?: Story['lang'],
): Finding[] {
  const issues: Finding[] = [];
  const issue: Warn = (code, en, zh, level = 'block') => {
    issues.push({ scene: index, code, en, zh, level });
  };
  if (!source) {
    issue('source', 'Missing evidence.', '分镜缺少依据。');
    return issues;
  }
  const text = scene.title + ' ' + scene.narration;
  const s = normalize(source.text);
  const spoken = normalize(text);
  if (lang === 'en' && /[\u3400-\u9fff]/.test(text) && !/[\u3400-\u9fff]/.test(source.text)) {
    issue(
      'mixed-language',
      'Check the unexpected Chinese characters in this English scene.',
      '英文镜头里出现了原文没有的汉字，请检查语言。',
      'review',
    );
  }
  const tokens = numberTokens(spoken);
  const absent = [...new Set(tokens.filter((t) => !hasNumber(s, t)))];
  if (absent.length)
    issue(
      'number',
      'Check the source for ' + absent.join(', '),
      '以下数字未匹配原文：' + absent.join('、'),
    );
  for (const m of spoken.matchAll(
    /(?<![.\d+-])(\d+(?:\.\d+)?)\s*(gb|mb|kb|fps|ms|km|ghz|milliseconds?|seconds?|毫秒|秒|公里|米)(?![a-z])/gi,
  )) {
    const u: Record<string, string> = {
      秒: 's',
      米: 'm',
      毫秒: 'ms',
      公里: 'km',
      second: 's',
      seconds: 's',
      millisecond: 'ms',
      milliseconds: 'ms',
    };
    if (
      !exactValue(source.text, m[1], m[2]) &&
      !exactValue(source.text, m[1], u[m[2]] ?? m[2]) &&
      !(u[m[2]] === 's' && exactValue(s, m[1], '秒')) &&
      !(u[m[2]] === 'ms' && exactValue(s, m[1], '毫秒'))
    ) {
      issue('unit', 'Check the unit for ' + m[0] + '.', '请检查 ' + m[0] + ' 的单位。');
      break;
    }
  }
  if (source.kind === 'passage') compareWording(s, scene, issue);
  // A score difference at fixed compute cannot establish a cost saving.
  const sameBudget =
    /(?:same|equal|fixed|matched|identical|constant) (?:comput(?:ational|ation|e) |training |inference |time )?(?:budget|cost|compute|flops|resources)|(?:同等|相同|相等|固定|一样)(?:的)?(?:计算|算力|时间|训练|推理)?(?:预算|成本|开销|计算量|算力)|(?:计算预算|计算开销|计算量|计算成本|算力)(?:相同|一致|固定|相等|不变)/;
  const saves =
    /(?:lower|less|fewer|reduced|smaller|reduces?|save[sd]?) (?:computational |training |inference |compute )?(?:cost|budget|flops|compute|computation|resources)|\bcheaper\b|(?:更低|更少|节省|降低|减少|较低|更小|更省)(?:了|的)?(?:计算|算力|训练|推理|时间)?(?:成本|预算|计算量|开销|算力)|(?:计算量|成本|预算|开销|算力)(?:更低|更少|减少|下降|降低)/;
  if (sameBudget.test(s) && !saves.test(s) && saves.test(spoken)) {
    const uncertain = [scene.title, scene.narration]
      .flatMap((v) => normalize(v).split(/(?<=[.!?。！？])\s*(?!\d)/))
      .filter((sentence) => saves.test(sentence))
      .every((sentence) =>
        /[?？]|\b(?:no|not|doesn['’]t|cannot|can't|unclear|whether)\b|无法|不代表|不意味着|没[有能]|不能|并非|能否|是否/.test(
          sentence,
        ),
      );
    issue(
      'budget',
      'A fixed-budget comparison alone cannot establish lower cost. Keep the original constraint.',
      '同等预算下的结果不能直接推出成本更低。请保留原始比较条件。',
      uncertain ? 'review' : 'block',
    );
  }
  const pairs = scopes(s);
  if (source.kind === 'passage' && tokens.some((v) => v.endsWith('%'))) {
    // A sentence can report both an absolute accuracy and a separate relative gain.
    const relativeValues = Array.from(
      s.matchAll(
        /(\d+(?:\.\d+)?%)\s+relative\b|\brelative (?:gain|improvement|reduction|decrease|increase) of (\d+(?:\.\d+)?%)|相对(?:增幅|提升|降低|变化)(?:了|为)?\s*(\d+(?:\.\d+)?%)/g,
      ),
      (m) => m[1] ?? m[2] ?? m[3],
    );
    if (
      (!relativeValues.length || relativeValues.some((value) => tokens.includes(value))) &&
      /(?:\d%\s+relative\b|\brelative (?:gain|improvement|reduction|decrease|increase)|相对(?:增幅|提升|降低|变化))/.test(
        s,
      ) &&
      !/\brelative\b|相对/.test(spoken)
    ) {
      issue(
        'relative',
        'Keep the relative-change qualifier. A relative gain is different from a percentage-point change.',
        '请保留“相对变化”的限定，并与百分点变化区分。',
      );
    }
    for (const k of ['1', '5']) {
      const metric = new RegExp(
        'top[- ]?' +
          k +
          '(?:\\s+(?:test|classification))?\\s+(?:accuracy|error|score)|top[- ]?' +
          k +
          '(?:准确率|错误率)',
      );
      if (metric.test(s) && !new RegExp('top[- ]?' + k + '\\b|前\\s*' + k + '\\s*名').test(spoken)) {
        issue(
          'top-k',
          'Preserve top-' + k + ' when reporting this score.',
          '报告这个数字时请保留 Top-' + k + ' 限定。',
        );
      }
    }
  }
  if (source.kind === 'passage') {
    // A score obtained with a probe is not necessarily the accuracy of the encoder itself.
    const probe =
      /\blinear (?:probe|probing|classifiers?|evaluation|eval|readout|heads?)\b|(?<!非)线性(?:分类器|探针|评估|评测|读出|分类头)/;
    if (probe.test(s) && tokens.some((v) => v.endsWith('%')) && !probe.test(spoken))
      issue(
        'linear-evaluation',
        'Keep the linear evaluation setup with the score. Identify the classifier or probe.',
        '报告这个分数时请说明使用线性分类器或线性评估。',
        'review',
      );
    const splits = [
      /\btest[- ](?:set|split|data|accuracy|error|samples?|images?|examples?|performance|scores?)\b|测试(?:集|划分|样本|数据)/,
      /\b(?:validation|val|dev)[- ](?:set|split|data|accuracy|error|samples?|images?|examples?|performance|scores?)\b|(?:验证|开发)(?:集|划分|样本|数据)/,
      /\btrain(?:ing)?[- ](?:set|split|data|samples?|images?|examples?)\b|训练(?:集|划分|样本|数据)/,
    ];
    if (splits.some((pattern) => pattern.test(spoken) && !pattern.test(s))) {
      issue(
        'added-split',
        'Check the dataset split. The cited excerpt does not explicitly name the added split.',
        '请核实新增的训练集、验证集或测试集说法，选段未明确提及该划分。',
        'review',
      );
    }
    const labels = [
      'imagenet',
      'cifar',
      'wikitext',
      'ms coco',
      'squad',
      'cityscapes',
      'mnist',
      'glue',
      'nuscenes',
      'waymo',
      'argoverse',
      'kinetics',
      'mmlu',
      'pascal voc',
      'etth',
      'ettm',
    ];
    for (const label of labels) {
      if (spoken.includes(label) && !s.includes(label)) {
        issue(
          'added-dataset',
          'Check the named dataset. This passage does not mention ' + label + '.',
          '请核对补入的数据集，所选段落未提及 ' + label + '。',
          'review',
        );
      }
    }
    if (
      /(?:提高|提升|改善|加快|加速).{0,11}(?:训练速度|训练效率|计算效率)|faster training|improves? (?:training|computational) efficiency/.test(
        spoken,
      ) &&
      !/(?:efficien|faster|speed|runtime|wall.clock|效率|速度)/.test(s)
    ) {
      issue(
        'added-efficiency',
        'This excerpt does not give a speed or efficiency comparison.',
        '选段未直接比较速度或效率，请核查新增的效率表述。',
        'review',
      );
    }
  }
  if (/百分之/.test(chinesePercentages(spoken)) && !/百分之/.test(s))
    issue(
      'written-percent',
      'Use literal digits for percentages.',
      '请改用原文中的阿拉伯数字表达百分比。',
    );
  if (/(?:数十|几十|几百|成百上千|[零一二两三四五六七八九十百千万亿]+)倍/.test(spoken) && !/倍/.test(s))
    issue('written-ratio', 'Keep ratios in the notation used by the paper.', '倍数请保留原文数字形式。');
  const used = pairs.filter(([pct]) => tokens.includes(pct));
  for (const [pct, condition] of used) {
    if (!tokens.includes(condition)) {
      issue(
        'condition',
        pct + ' needs its horizon ' + condition + '.',
        pct + ' 需带上对应预测长度 ' + condition + '。',
      );
    }
  }
  if (used.length > 1) {
    const percentOrder = tokens.filter((t) => used.some(([x]) => x === t));
    const horizonOrder = tokens.filter((t) => pairs.some(([, x]) => x === t));
    if (
      percentOrder.length === horizonOrder.length &&
      percentOrder.some((x, i) => !pairs.some(([p, h]) => x === p && h === horizonOrder[i]))
    ) {
      issue(
        'pair-order',
        'Percentages and horizons appear in a conflicting order.',
        '百分数和预测长度的对应顺序与原文冲突。',
      );
    }
  }
  if (
    tokens.some((v) => v.endsWith('%')) &&
    /\bmse\b/.test(s) &&
    !/\bmse\b|均方误差|mean squared error/.test(spoken)
  )
    issue('metric-scope', 'Name MSE as the measured quantity.', '请写明这里比较的是均方误差 MSE。');
  if (
    /trainable parameters?/.test(s) &&
    /参数|parameters?/.test(spoken) &&
    !/可训练|更新的参数|trainable|parameters? (?:to |that )?(?:update|train)/.test(spoken)
  )
    issue('trainable', 'Preserve the trainable-parameter qualifier.', '请保留“可训练参数”限定。');
  if (
    /\b(?:often|sometimes|generally|typically|usually)\b|通常|一般而言|往往/.test(s) &&
    /%|outperform|better|faster|superior|beat(?:s)?\b|超过|优于|更好|更快|胜过/.test(spoken) &&
    !/\boften\b|sometimes|occasionally|generally|typically|usually|部分|通常|一般|有时|经常|往往|常在|常有|一些/.test(
      spoken,
    )
  )
    issue(
      'frequency',
      'Keep the frequency qualifier.',
      '请保留“通常”“有时”等频率限定。',
      /%/.test(spoken) && /\b(?:often|sometimes)\b/.test(s) ? 'block' : 'review',
    );
  if (
    /current(?:ly)? (?:the )?best|still the best|目前最优|当前最先进|迄今最好|至今领先|全面超越|所有场景|绝对安全/.test(
      spoken,
    ) &&
    !s.includes(spoken)
  )
    issue(
      'unbounded',
      'Limit this claim to the paper’s tests and date.',
      '把结论限定到论文的测试范围和发表时间。',
    );
  if (/(?:降低|减少|缩减|下降|增加|提升|缩小|升高)了?\s*\d+(?:\.\d+)?\s*倍/.test(spoken))
    issue('factor', 'Use an unambiguous ratio.', '请明确哪个数更小，避免用“降低几倍”。');
  if (
    source.kind === 'passage' &&
    /显著|大幅|significant(?:ly)?|substantially/i.test(spoken) &&
    !/significant|substantial|显著|大幅/.test(s)
  )
    issue(
      'strength',
      'Check the claimed strength of this result.',
      '请核对“显著”等强度措辞是否有依据。',
      'review',
    );
  if (
    /(?:\bbest\b|\bstate.of.the.art\b|最优|最佳|最先进|证明|导致|causes?|proves?)/i.test(text) &&
    source.kind === 'passage'
  )
    issue(
      'scope',
      'Check the scope, date and causal wording.',
      '请核对比较范围、时间和因果措辞。',
      'review',
    );
  if (
    /improv|lower|decreas/.test(s) &&
    /(?:误差|错误率)(?:有|得到|获得|相对)?(?:提高|上升|提升|增加)/.test(spoken)
  )
    issue('direction', 'Check the sign of the error change.', '请检查误差改善的方向。');
  if (
    /(?:\b(?:may|might|could|suggests)\b|可能|或许)/.test(s) &&
    !/(?:may|might|could|suggest|可能|有望|或许|似乎)/.test(spoken) &&
    source.kind === 'passage'
  )
    issue('hedge', 'The source expresses uncertainty.', '原文有不确定性措辞，请核对。', 'review');
  if (
    source.kind === 'passage' &&
    ((/(?:末尾|最后一个位置|序列尾|at the end of|append(?:s|ed|ing)?\b)/.test(spoken) &&
      !/append|end of (?:a|the) sequence|last (?:token|position)|末尾|最后一个位置/.test(s)) ||
      (/(?:前置|开头|首位|prepend(?:s|ed|ing)?\b)/.test(spoken) &&
        !/prepend|beginning|first (?:token|position)|开头|首位|前置/.test(s)))
  )
    issue(
      'position',
      'Check the claimed position. The passage does not specify it.',
      '请检查插入位置，所选原文没有给出这个位置。',
      'review',
    );
  if (
    source.kind === 'passage' &&
    /\bet al[.]|\b(?:19|20)\d{2}\b.{0,20}(?:propos|introduc)|等人提出/.test(s)
  )
    issue(
      'attribution',
      'Check authorship. This excerpt may describe another paper.',
      '请核对方法的作者，该段可能在介绍其他论文。',
      'review',
    );
  checkArt(scene.art, source.text, issue);
  return issues;
}
export function audit(story: Story) {
  const issues = story.scenes.flatMap((scene, i) =>
    auditScene(
      scene,
      story.paper.evidence.find((e) => e.id === scene.evidence),
      i,
      story.lang,
    ),
  );
  if (!story.paper.sha256)
    story.scenes.forEach((s, i) => {
      if (s.art.kind === 'figure')
        issues.push({
          scene: i,
          level: 'block',
          code: 'pdf-identity',
          en: 'Use a region from the attached PDF.',
          zh: '框选内容需要原始 PDF。',
        });
    });
  const rootTokens = numberTokens(story.title + ' ' + story.shortName);
  const cited = new Set(story.scenes.map((s) => s.evidence));
  const full =
    story.paper.title +
    ' ' +
    story.paper.evidence
      .filter((q) => cited.has(q.id))
      .map((q) => q.text)
      .join(' ');
  if (rootTokens.some((n) => !hasNumber(full, n)))
    issues.push({
      scene: -1,
      code: 'title-number',
      level: 'block',
      en: 'Check the numbers in the film title.',
      zh: '请核对片名中的数字。',
    });
  return issues;
}
export function requireGrounded(story: Story) {
  const bad = audit(story).filter((x) => x.level === 'block');
  if (bad.length) throw new Error(bad.map((b) => '#' + (b.scene + 1) + ' ' + b[story.lang]).join(' '));
}
