import { z } from './validation.ts';

/** The only public hand-off between authoring, the player, and the encoder. */
export const language = z.enum(['en', 'zh']);
export type Language = z.infer<typeof language>;
export const tones = ['lagoon', 'violet', 'ember', 'blue'] as const;

export function text(limit: number) {
  return z
    .string()
    .trim()
    .min(1)
    .max(limit)
    .refine(
      (value) => !/[\x00-\x08\x0b-\x1f\u007f\u202a-\u202e\u2066-\u2069]/u.test(value),
      'Unsupported control character',
    );
}
export const arxivId = z.string().regex(/^\d{4}\.\d{4,5}(?:v[1-9]\d{0,2})?$/);
const unit = z.number().finite().min(0).max(1);
export const regionSchema = z
  .strictObject({ x: unit, y: unit, w: unit.min(0.02), h: unit.min(0.02) })
  .refine((r) => r.x + r.w <= 1.000001 && r.y + r.h <= 1.000001, 'Region lies outside the page');
export type Region = z.infer<typeof regionSchema>;
// The focus belongs to the selected crop. It never grants access to another part of a page.
const lensSchema = z.strictObject({
  x: unit,
  y: unit,
  zoom: z.number().finite().min(1).max(4),
  mode: z.enum(['zoom', 'highlight']).optional(),
});
export type Lens = z.infer<typeof lensSchema>;

export const evidenceSchema = z.strictObject({
  id: z.int().positive().max(10000),
  page: z.int().positive().max(10000),
  label: text(96),
  text: text(850),
  kind: z.enum(['passage', 'note']),
  figure: regionSchema.optional(),
});
export type Evidence = z.infer<typeof evidenceSchema>;
export const paperSchema = z
  .strictObject({
    title: text(250),
    authors: text(140).optional(),
    venue: text(70).optional(),
    arxiv: arxivId.optional(),
    sha256: z
      .string()
      .regex(/^[0-9a-f]{64}$/)
      .optional(),
    evidence: z.array(evidenceSchema).min(1).max(36),
  })
  .refine(
    (p) => new Set(p.evidence.map((e) => e.id)).size === p.evidence.length,
    'Duplicate evidence ID',
  )
  .refine(
    (p) => !!p.sha256 || p.evidence.every((e) => !e.figure),
    'Figure suggestions require a PDF identity.',
  );
export type Paper = z.infer<typeof paperSchema>;
const decimal = z.string().regex(/^(?:0|[1-9]\d{0,8})(?:\.\d{1,6})?$/);
const row = z.strictObject({ label: text(38), value: decimal });
export const artSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('figure'), region: regionSchema, focus: lensSchema.optional() }),
  z.strictObject({ kind: z.literal('obstacles') }),
  z.strictObject({ kind: z.literal('tradeoff') }),
  z.strictObject({ kind: z.literal('scores') }),
  z.strictObject({ kind: z.literal('mechanism') }),
  z.strictObject({ kind: z.literal('change') }),
  z.strictObject({ kind: z.literal('ablation') }),
  z.strictObject({ kind: z.literal('paired') }),
  z.strictObject({ kind: z.literal('range') }),
  z.strictObject({ kind: z.literal('combine') }),
  z.strictObject({ kind: z.literal('freeze') }),
  z.strictObject({ kind: z.literal('graph') }),
  z.strictObject({ kind: z.literal('horizons') }),
  z.strictObject({ kind: z.literal('passage'), focus: text(72).optional() }),
  z.strictObject({ kind: z.literal('metric'), value: decimal, unit: text(18).optional() }),
  z.strictObject({
    kind: z.literal('compare'),
    metric: text(45),
    context: text(75),
    unit: text(15),
    rows: z.array(row).min(2).max(4),
  }),
  z.strictObject({
    kind: z.literal('timeline'),
    observed: decimal,
    forecast: decimal,
    unit: z.enum(['s', 'ms', 'min', 'steps', 'frames', '秒', '步', '帧']),
  }),
  z.strictObject({ kind: z.literal('flow'), steps: z.array(text(35)).min(2).max(4) }),
  z.strictObject({
    kind: z.literal('windows'),
    length: z.int().min(4).max(8192),
    size: z.int().min(2).max(512),
    stride: z.int().min(1).max(512),
    pad: z.boolean(),
  }),
  z.strictObject({ kind: z.literal('routes'), count: z.int().min(2).max(32), reveal: z.boolean() }),
  z.strictObject({
    kind: z.literal('noise'),
    from: z.number().min(0).max(1),
    to: z.number().min(0).max(1),
  }),
]);
export type Art = z.infer<typeof artSchema>;
export type ArtKind = Art['kind'];
export type View<K extends ArtKind> = Extract<Art, { kind: K }>;
export const sceneSchema = z.strictObject({
  evidence: z.int().positive(),
  title: text(86),
  narration: text(320),
  seconds: z.number().finite().min(1.5).max(35),
  art: artSchema,
});
export type Scene = z.infer<typeof sceneSchema>;
export const storySchema = z.strictObject({
  version: z.literal(1),
  lang: language,
  title: text(110),
  shortName: text(40),
  palette: z.enum(tones),
  paper: paperSchema,
  scenes: z.array(sceneSchema).min(1).max(8),
});
export type Story = z.infer<typeof storySchema>;

export function evidenceOf(story: Story, scene: Scene) {
  const hit = story.paper.evidence.find((e) => e.id === scene.evidence);
  if (!hit) throw new Error('Missing evidence #' + scene.evidence);
  return hit;
}
export function pageLink(paper: Paper, page: number) {
  return paper.arxiv && arxivId.safeParse(paper.arxiv).success
    ? `https://arxiv.org/pdf/${paper.arxiv}#page=${Number(page)}`
    : undefined;
}
export function slug(value: string) {
  return (
    value
      .toLowerCase()
      .normalize('NFKC')
      .replace(/[^\p{L}\p{N}-]+/gu, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 50) || 'citemotion'
  );
}
export function parseStory(value: unknown): Story {
  const data = storySchema.safeParse(value);
  if (!data.success) {
    const issue = data.error.issues[0];
    throw new Error('Invalid story at ' + issue.path.join('.') + ' · ' + issue.message.slice(0, 180));
  }
  return data.data;
}
