import paper from '../../examples/field-test.json' with { type: 'json' };
import recorded from '../../examples/field-results.json' with { type: 'json' };
import { paperSchema, type Language } from './story.ts';
import { compilePlan, type RequestPlan } from './planner.ts';
import { proposeChange } from './rewrite.ts';

// Both examples come from a fixed, fictional exercise. No model is invoked at playback.
export function fieldExample(lang: Language) {
  const input: RequestPlan = {
    paper: paperSchema.parse(paper),
    lang,
    angle: 'results',
    picks: [1, 2, 3, 4],
  };
  const { draft, independent } = recorded[lang];
  const whole = compilePlan(input, {
    shortName: draft.shortName,
    title: draft.title,
    scenes: draft.scenes.map((s, i) => ({ ...s, slot: i + 1 })),
  });
  // Single-shot writes do not generate a film title. Share the first draft’s title.
  const separate = independent.reduce(
    (story, take, i) => proposeChange(story, i, take.words).next,
    whole,
  );
  return { whole, separate };
}
