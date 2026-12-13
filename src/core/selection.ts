import { comparable } from './edit.ts';
import { evidenceOf, type Story } from './story.ts';
import { proposeChange } from './rewrite.ts';

export function compatibleShots(current: Story, other: Story) {
  if (
    !comparable(current, other) ||
    current.paper.arxiv !== other.paper.arxiv ||
    current.paper.sha256 !== other.paper.sha256
  )
    return false;
  return current.scenes.every((scene, i) => {
    const next = other.scenes[i];
    const a = evidenceOf(current, scene),
      b = evidenceOf(other, next);
    return (
      a.kind === b.kind && a.page === b.page && JSON.stringify(scene.art) === JSON.stringify(next.art)
    );
  });
}

// Copy only a pair of strings per chosen scene. Keep the current evidence bindings,
// film metadata and visuals. A changed narration gets a new duration estimate.
export function selectWording(current: Story, other: Story, picks: number[]) {
  if (!compatibleShots(current, other))
    throw new Error('These drafts use different source material or visuals.');
  if (new Set(picks).size !== picks.length) throw new Error('Duplicate scene.');
  return picks.reduce((story, i) => {
    const scene = other.scenes[i];
    if (!scene || !Number.isInteger(i)) throw new Error('Invalid scene.');
    return proposeChange(story, i, { title: scene.title, narration: scene.narration }).next;
  }, current);
}
