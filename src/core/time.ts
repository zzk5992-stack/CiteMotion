import type { Scene, Story } from './story.ts';

export const clamp = (x: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x));
export const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
export const smooth = (v: number) => {
  const x = clamp(v);
  return x * x * (3 - 2 * x);
};
export const ramp = (p: number, a: number, b: number) => smooth((p - a) / (b - a));
export const easeOut = (v: number) => 1 - (1 - clamp(v)) ** 3;

export function estimateSeconds(text: string) {
  const words = text.match(/[a-z0-9%]+(?:['’.-][a-z0-9]+)*/gi)?.length ?? 0;
  const han = text.match(/[\u3400-\u9fff]/g)?.length ?? 0;
  return Math.round(clamp(1.1 + words / 2.55 + han / 4.7, 4.5, 32) * 10) / 10;
}
export function duration(s: Story) {
  return s.scenes.reduce((sum, v) => sum + v.seconds, 0);
}
export function sceneStart(s: Story, index: number) {
  return s.scenes.slice(0, index).reduce((sum, v) => sum + v.seconds, 0);
}
export function at(s: Story, t: number) {
  let start = 0;
  for (const [index, scene] of s.scenes.entries()) {
    const end = start + scene.seconds;
    if (t < end || index === s.scenes.length - 1) {
      const p = clamp((t - start) / scene.seconds);
      return { scene, index, start, end, p, local: p * scene.seconds };
    }
    start = end;
  }
  throw new Error('Empty story');
}
export function clock(s: number) {
  const n = Math.floor(Math.max(s, 0));
  return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0');
}
function stamp(t: number) {
  const ms = Math.round(t * 1000);
  const to = (n: number, d = 2) => String(n).padStart(d, '0');
  return (
    to(Math.floor(ms / 3600000)) +
    ':' +
    to(Math.floor(ms / 60000) % 60) +
    ':' +
    to(Math.floor(ms / 1000) % 60) +
    ',' +
    to(ms % 1000, 3)
  );
}
/** Segment once. The canvas and the caption sidecar share these same boundaries. */
export function cues(s: Scene) {
  const zh = /[\u3400-\u9fff]/u.test(s.narration);
  const max = zh ? 32 : 84;
  const lines: string[] = [];
  const text = s.narration.replace(/\s+/g, ' ').trim();
  let rest = text;
  while (rest.length > max) {
    const part = rest.slice(0, max);
    const punctuation = Array.from(part.matchAll(/(?:[。！？，；、]|[.!?,;:](?=\s))/gu)).map(
      (m) => m.index! + 1,
    );
    const boundary = punctuation.filter((n) => n > max * 0.38).pop();
    let cut = boundary ?? (part.lastIndexOf(' ') > max * 0.52 ? part.lastIndexOf(' ') : max);
    // Don't turn “65.1%” into separate “65.” and “1%” subtitles, or split surrogate pairs.
    for (const m of rest.matchAll(
      /[+\-−]?\d+(?:[.,]\d+)*(?:\s?(?:[%％×]|ms|MB|GB|Hz|km|cm|kg))?|[a-zA-Z][\w-]*|\p{Extended_Pictographic}\uFE0F?/gu,
    )) {
      const start = m.index,
        end = start + m[0].length;
      if (start >= cut) break;
      if (end > cut && start > 0 && m[0].length <= max) {
        cut = start;
        break;
      }
    }
    if (/[\uD800-\uDBFF]/.test(rest[cut - 1])) cut--;
    if (/^[。！？，；、]/.test(rest.slice(cut))) cut++;
    lines.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trimStart();
  }
  if (rest) lines.push(rest);
  const weights = lines.map((x) => Math.sqrt(Math.max(1, x.length)) * (0.75 + (x.length / max) * 0.25));
  const total = weights.reduce((a, b) => a + b, 0);
  let offset = 0;
  return lines.map((text, i) => {
    const start = offset / total;
    offset += weights[i];
    return { text, start, end: offset / total };
  });
}
export function caption(s: Scene, p: number) {
  const rows = cues(s);
  return (rows.find((r) => p < r.end) ?? rows[rows.length - 1])?.text ?? '';
}
export function toSrt(s: Story) {
  const lines: string[] = [];
  let t = 0;
  for (const item of s.scenes) {
    for (const q of cues(item)) {
      lines.push(
        [
          String(lines.length + 1),
          stamp(t + q.start * item.seconds) + ' --> ' + stamp(t + q.end * item.seconds),
          q.text,
        ].join('\n'),
      );
    }
    t += item.seconds;
  }
  return lines.join('\n\n') + '\n';
}
