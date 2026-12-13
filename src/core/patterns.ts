/**
 * Narrow, deliberately inspectable grammars. The storyboard stores only the
 * pattern name. Labels, values and ordering are parsed from the attached text
 * for both validation and painting.
 */
const short = (s: string) => s.normalize('NFKC').replace(/\s+/g, ' ').replace(/\s+%/g, '%').trim();

export type Pair = { label: string; first: string; second: string };
export function changes(text: string) {
  const s = short(text);
  const rows: Pair[] = [];
  const re =
    /\b(mAP|miss rate|error rate|top-1 error|accuracy|F1 score|F1|recall|precision|BLEU|AUC|success rate|validation error|test error|collision rate)\s+(?:\w+\s+){0,2}from\s+(\d{1,3}(?:\.\d{1,3})?)%\s+to\s+(\d{1,3}(?:\.\d{1,3})?)%/gi;
  for (const m of s.matchAll(re))
    if (+m[2] <= 100 && +m[3] <= 100) rows.push({ label: m[1], first: m[2], second: m[3] });
  const zh =
    /(准确率|漏检率|召回率|错误率|碰撞率|成功率)(?:从|由)\s*(\d{1,3}(?:\.\d{1,3})?)%\s*(?:提高|上升|下降|降低|增长|变化)?(?:到|至)\s*(\d{1,3}(?:\.\d{1,3})?)%/g;
  for (const m of s.matchAll(zh))
    if (+m[2] <= 100 && +m[3] <= 100) rows.push({ label: m[1], first: m[2], second: m[3] });
  return rows.length >= 1 && rows.length <= 2 ? rows : undefined;
}
export function ablation(text: string) {
  const s = short(text);
  const m =
    /(\d{1,3}(?:\.\d+)?)%\s+(?:of the time )?with\s+([\w .-]{2,35}?),\s*(?:compared to|versus|vs\.?|against)\s+(\d{1,3}(?:\.\d+)?)%\s+without\s+\2(?=[.!?,;]|$)/i.exec(
      s,
    );
  if (!m || +m[1] > 100 || +m[3] > 100) return;
  const metric = [
    ...s.matchAll(
      /\b(colliding predictions|collision rate|miss rate|error rate|accuracy|recall|precision|success rate)\b/gi,
    ),
  ]
    .filter((x) => x.index! < m.index)
    .at(-1);
  if (!metric) return;
  return { label: metric[1], setting: m[2], first: m[1], second: m[3] };
}
export function parallelValues(text: string) {
  const s = short(text);
  const m =
    /\bboth ([A-Za-z][\w.-]{1,21}) and ([A-Za-z][\w.-]{1,21}) [^.%]{1,120}?(\d{1,3}(?:\.\d+)?)% and (\d{1,3}(?:\.\d+)?)% respective (average )?(accuracy improvement|error reduction|recall improvement|improvements?)/i.exec(
      s,
    );
  if (!m || m[1] === m[2]) return;
  return { first: m[3], second: m[4], label: (m[5] ?? '') + m[6], a: m[1], b: m[2] };
}
export function valueRange(text: string) {
  const s = short(text);
  const m = /(\d{1,3}(?:\.\d+)?)%\s*(?:~|∼|–|—|to|至|到)\s*(\d{1,3}(?:\.\d+)?)%/i.exec(s);
  if (!m || +m[1] >= +m[2] || +m[2] > 100) return;
  if (!/often|sometimes|常常|往往|有时|通常/i.test(s)) return;
  return { first: m[1], second: m[2], often: /often|常常|往往|通常/i.test(s) };
}
export function combine(text: string) {
  const s = short(text);
  const m =
    /(?:combine|integrate|aggregate|fuse|merg[e])(?:s|d)?\s+(?:[\w-]+\s+){0,3}(?:across|from|over)\s+([^.!?;:]{8,128})[.!?;]/i.exec(
      s,
    );
  if (!m) return;
  const inputs = m[1].split(/,\s*(?:and\s+)?|\s+and\s+/g).map((x) => x.trim());
  if (inputs.length < 2 || inputs.length > 4 || inputs.some((w) => w.length < 2 || w.length > 28))
    return;
  return { inputs };
}
export function freeze(text: string) {
  const s = short(text);
  return (
    /(?:freez(?:e|ing|es)|frozen)/i.test(s) &&
    /trainable/i.test(s) &&
    /(?:low.?rank|rank decomposition)/i.test(s) &&
    /\bweights?\b/i.test(s)
  );
}
export function interactionGraph(text: string) {
  return (
    /\b(?:agents?|pedestrians?|vehicles?|people|human|trajectories|interactions (?:as|using|with)|interaction graph)\b|行人|车辆|轨迹|交互图/i.test(
      text,
    ) && /\bgraph\b|图卷积|关系图/i.test(text)
  );
}
export function obstacles(t: string) {
  return (
    /(?:trajector|path|轨迹|路径)/i.test(t) && /(?:map|地图)/i.test(t) && /obstacle|障碍物/i.test(t)
  );
}
export function tradeoff(text: string) {
  const s = short(text);
  const m =
    /trade[ -]?off(?:s)?\s+between\s+([a-z][\w -]{1,32}?)\s+and\s+([a-z][\w -]{1,32}?)(?:[.,;]|$)/i.exec(
      s,
    ) ??
    /在([\u3400-\u9fff]{2,15}?)(?:和|与)([\u3400-\u9fff]{2,15}?)之间(?:做出|进行)?(?:权衡|取舍)/.exec(s);
  return m && m[1] !== m[2] ? { left: m[1], right: m[2] } : undefined;
}
export function scores(text: string) {
  const s = short(text);
  const head =
    /\b(accuracy|F1 score|mAP|recall|precision|error rate) (?:of |is |was )?(\d{1,3}(?:\.\d+)?% on )/i.exec(
      s,
    );
  if (!head) return;
  const tail = s.slice(head.index).split(/[.!?](?:\s|$)|;/)[0];
  const rows = [
    ...tail.matchAll(/(?<![.\d])(\d{1,3}(?:\.\d+)?)% on (?:the )?([a-z][\w-]*)(?=[, ]|$)/gi),
  ].map((m) => ({ label: m[2], value: m[1] }));
  if (
    rows.length < 2 ||
    rows.length > 4 ||
    rows.length !== tail.split('%').length - 1 ||
    new Set(rows.map((r) => r.label)).size !== rows.length ||
    rows.some((r) => +r.value > 100) ||
    !rows.some((r) => +r.value > 0)
  )
    return;
  return { label: head[1], rows };
}
export function mechanism(text: string) {
  const s = short(text);
  const re =
    /(?:we|our (?:method|model|approach)) (?:introduce|use|develop|propose|adopt)s? (?:an? |the )?([a-z][\w\- ]{3,54}?) (?:in order )?to (?:perform )?([a-z][\w\- ]{4,65}?)(?:[,.!?;]|$)/i;
  const m =
    re.exec(s) ??
    /(?:我们|本文)(?:采用|提出|设计)(?:了)?([^，。；]{2,23}?)(?:来|用于|以便)([^，。；]{2,27})(?:[，。；]|$)/.exec(
      s,
    );
  if (m && !/due to|compared|relative|but |according |against |\b(?:not|avoid|fail)\b/i.test(m[0]))
    return { means: m[1], goal: m[2] };
}
export const patterns = {
  scores,
  tradeoff,
  mechanism,
  obstacles,
  change: changes,
  ablation,
  paired: parallelValues,
  range: valueRange,
  combine,
  freeze,
  graph: interactionGraph,
};
export type Pattern = keyof typeof patterns;
