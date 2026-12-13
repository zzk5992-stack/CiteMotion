/**
 * Repeat the small, fixed, local-only study. Supply the six versioned files,
 * review the output directory, and never publish the underlying PDFs or drafts.
 */
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import * as pdf from 'pdfjs-dist/legacy/build/pdf.mjs';
import { readPdf } from '../src/core/extract.ts';
import { activity, extractive, passages, type RequestPlan } from '../src/core/planner.ts';
import { audit } from '../src/core/grounding.ts';
import { generate, review } from '../src/local/providers.ts';

export const validation = [
  '1511.06434v1',
  '1907.11692v1',
  '2305.14314v1',
  '2002.05709v1',
  '1603.02754v1',
  '1412.6980v1',
];
export const original = [
  '1704.04861v1',
  '1909.11942v1',
  '2010.11929v1',
  '1710.10903v1',
  '2310.06625v1',
  '2010.02502v1',
];
const [folder, out, port, set = 'original'] = process.argv.slice(2);
if (!['original', 'validation'].includes(set)) throw new Error('Choose original or validation');
const cohort = set === 'validation' ? validation : original;
if (!folder || !out || !port || !/^[1-9]\d{3,4}$/.test(port))
  throw new Error(
    'Usage: tsx scripts/study.ts PDF_DIRECTORY NEW_RESULTS_DIRECTORY LOCAL_PORT [original|validation]',
  );
const conn = {
  provider: 'compatible' as const,
  base: 'http://127.0.0.1:' + port + '/v1',
  model: 'default_model',
};
await mkdir(out, { mode: 0o700 });
const records = [];
for (const id of cohort) {
  const item: Record<string, unknown> = { id };
  let stage = 'read';
  const start = performance.now();
  try {
    const paper = await readPdf(pdf, new Uint8Array(await readFile(join(folder, id + '.pdf'))));
    const req: RequestPlan = { paper, lang: 'zh', angle: 'results' };
    item.sha256 = paper.sha256;
    item.excerpts = paper.evidence.length;
    item.picks = passages(req).map((q) => q.id);
    const draft = extractive(req);
    item.visuals = draft.scenes.map((q) => q.art.kind);
    item.prepareMs = Math.round(performance.now() - start);
    stage = 'draft';
    const a = await generate(conn, req);
    item.draftMs = a.usage.ms;
    item.inputTokens = a.usage.inputTokens;
    item.outputTokens = a.usage.outputTokens;
    item.separatorsRestored = a.usage.separatorsRestored ?? false;
    item.checks = activity(a.story);
    item.flags = audit(a.story).map((x) => x.code);
    await writeFile(join(out, id + '.private.json'), JSON.stringify(a, null, 2));
    stage = 'review';
    const r = await review(conn, a.story);
    item.reviewMs = r.usage.ms;
    item.kept = r.notes.length;
    item.discarded = r.discarded;
    await writeFile(join(out, id + '.review.private.json'), JSON.stringify(r, null, 2));
  } catch (e) {
    item.failed = stage;
    console.error(id, stage, e instanceof Error ? e.message.slice(0, 120) : 'error');
  }
  item.elapsedMs = Math.round(performance.now() - start);
  records.push(item);
  console.log(JSON.stringify(item));
  await writeFile(join(out, 'summary.json'), JSON.stringify(records, null, 2) + '\n');
}
