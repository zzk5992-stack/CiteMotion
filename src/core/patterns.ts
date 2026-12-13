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
    /(?:interactions?|agents?|pedestrians?|行人|交互)/i.test(text) &&
    /\bgraph\b|图卷积|关系图/i.test(text)
  );
}
export const patterns = {
  change: changes,
  ablation,
  paired: parallelValues,
  range: valueRange,
  combine,
  freeze,
  graph: interactionGraph,
};
export type Pattern = keyof typeof patterns;
