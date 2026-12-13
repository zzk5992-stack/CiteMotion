import { parseStory, type Story, type Scene, evidenceOf, type Art } from './story.ts';
import { visualOptions } from './visuals.ts';
import { checkArt } from './grounding.ts';
import { duration } from './time.ts';
import type { RequestPlan } from './planner.ts';

export function selectedOnly(story: Story): Story {
  const ids = new Set(story.scenes.map((s) => s.evidence));
  return {
    ...story,
    paper: { ...story.paper, evidence: story.paper.evidence.filter((e) => ids.has(e.id)) },
  };
}
// Redrafting narration may reorder the selected excerpts. Camera moves
// follow an unchanged source/crop, never just an index in the timeline.
export function retainFocus(previous: Story, next: Story) {
  if (!previous.paper.sha256 || previous.paper.sha256 !== next.paper.sha256) return next;
  for (const scene of next.scenes) {
    const current = scene.art;
    if (current.kind !== 'figure' || current.focus) continue;
    const evidence = evidenceOf(next, scene);
    const matches = previous.scenes.filter((s) => {
      if (s.art.kind !== 'figure' || s.evidence !== scene.evidence) return false;
      const from = evidenceOf(previous, s);
      return (
        from.page === evidence.page &&
        from.text === evidence.text &&
        JSON.stringify(s.art.region) === JSON.stringify(current.region)
      );
    });
    if (matches.length !== 1) continue;
    const old = matches[0].art;
    if (old.kind === 'figure' && old.focus) current.focus = { ...old.focus };
  }
  return next;
}
export function toRequest(story: Story): RequestPlan {
  return {
    paper: story.paper,
    lang: story.lang,
    picks: [...new Set(story.scenes.map((s) => s.evidence))].slice(0, 4),
    angle: 'overview',
  };
}
export function choices(scene: Scene, story: Story) {
  const text = evidenceOf(story, scene).text;
  const items = visualOptions(text);
  const source = evidenceOf(story, scene);
  if (source.figure && scene.art.kind !== 'figure')
    items.unshift({ kind: 'figure', region: source.figure });
  let valid = true;
  checkArt(scene.art, text, () => (valid = false));
  if (!items.some((art) => JSON.stringify(art) === JSON.stringify(scene.art))) items.unshift(scene.art);
  return {
    items,
    valid,
    selected: items.findIndex((art) => JSON.stringify(art) === JSON.stringify(scene.art)),
  };
}
export function sceneWithArt(story: Story, index: number, art: Art) {
  const scene = story.scenes[index];
  let supported = true;
  checkArt(art, evidenceOf(story, scene).text, () => (supported = false));
  if (!supported) throw new Error('Unsupported visual');
  return { ...scene, art };
}
export function align(story: Story, seconds: number) {
  const scale = seconds / duration(story);
  if (
    !Number.isFinite(scale) ||
    scale <= 0 ||
    story.scenes.some((s) => s.seconds * scale < 1.5 || s.seconds * scale > 35)
  )
    throw new Error(
      'Audio length does not fit these scenes (1.5–35 s per scene). / 音频无法匹配分镜，每段需要 1.5 到 35 秒。',
    );
  return parseStory({
    ...story,
    scenes: story.scenes.map((s) => ({ ...s, seconds: s.seconds * scale })),
  });
}
export function comparable(a: Story, b: Story) {
  if (a.lang !== b.lang || a.paper.title !== b.paper.title || a.scenes.length !== b.scenes.length)
    return false;
  return a.scenes.every((s, i) => evidenceOf(a, s).text === evidenceOf(b, b.scenes[i]).text);
}
export function sourceForReview(story: Story, indices: number[]) {
  const chosen = [...new Set(indices)].sort((a, b) => a - b);
  if (chosen.some((i) => !Number.isInteger(i) || i < 0 || i >= story.scenes.length) || !chosen.length)
    throw new Error('Choose valid scenes.');
  return {
    story: selectedOnly({ ...story, scenes: chosen.map((i) => story.scenes[i]) }),
    original: chosen,
  };
}
