import { wordingSchema, type RewriteRequest, type RewriteResult } from '../core/rewrite.ts';
import type { Availability, Connection } from '../core/providers.ts';
import { destination } from '../core/providers.ts';
import type { RequestPlan, PlanResult, ReviewResult, ModelUse } from '../core/planner.ts';
import { parseStory, type Story } from '../core/story.ts';
import { tr } from './ui.ts';
let session: string | undefined;
export let local: Availability | undefined;
export async function discover() {
  if (location.hostname !== '127.0.0.1' || location.protocol !== 'http:') return;
  try {
    const res = await fetch('/api/session', {
      headers: { 'X-CiteMotion': 'session' },
      cache: 'no-store',
      mode: 'same-origin',
      redirect: 'error',
      signal: AbortSignal.timeout(2400),
    });
    if (!res.ok) return;
    const data = await res.json();
    if (
      typeof data.token === 'string' &&
      data.token.length >= 32 &&
      Array.isArray(data.available?.keys)
    ) {
      session = data.token;
      local = data.available;
    }
  } catch {
    /* Static demo in development. */
  }
}
async function call(action: string, body: object, signal?: AbortSignal) {
  if (!session) throw new Error(tr('Open the local studio first.', '请先启动本地工作台。'));
  const r = await fetch('/api/' + action, {
    method: 'POST',
    // WebKit and Firefox can send Origin: null under the page's no-referrer policy.
    // Limit this exception to the local origin. Never include the page path or query.
    referrerPolicy: 'strict-origin',
    mode: 'same-origin',
    redirect: 'error',
    cache: 'no-store',
    headers: { 'X-CiteMotion': session, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...body, action }),
    signal,
  });
  if (!r.ok) {
    const error = (await r.json().catch(() => ({}))).error;
    throw new Error(typeof error === 'string' ? error.slice(0, 380) : 'HTTP ' + r.status);
  }
  return r;
}
const settings = (connection: Connection) => ({
  connection,
  approvedDestination: destination(connection),
});
export async function testModel(c: Connection, signal?: AbortSignal): Promise<{ usage: ModelUse }> {
  return (await call('test', settings(c), signal)).json();
}
export async function askModel(
  c: Connection,
  plan: RequestPlan,
  signal?: AbortSignal,
): Promise<PlanResult> {
  const result = await (await call('generate', { ...settings(c), plan }, signal)).json();
  return { story: parseStory(result.story), usage: result.usage };
}
export async function rewriteScene(
  c: Connection,
  input: RewriteRequest,
  signal?: AbortSignal,
): Promise<RewriteResult> {
  const result = await (await call('rewrite', { ...settings(c), input }, signal)).json();
  return { words: wordingSchema.parse(result.words), usage: result.usage };
}
export async function proofread(
  c: Connection,
  story: Story,
  signal?: AbortSignal,
): Promise<ReviewResult> {
  return (await call('review', { ...settings(c), story }, signal)).json();
}
export async function getArxiv(id: string, signal?: AbortSignal) {
  return (await call('arxiv', { id }, signal)).blob();
}
export async function speech(
  story: Story,
  voice: number | import('../core/speech.ts').SpeechApi,
  signal?: AbortSignal,
) {
  const r =
    typeof voice === 'object'
      ? await call(
          'speech',
          {
            data: { config: voice, lines: story.scenes.map((s) => s.narration) },
            approvedDestination: voice.base,
          },
          signal,
        )
      : await call(
          'voice',
          { data: { lang: story.lang, voice, lines: story.scenes.map((s) => s.narration) } },
          signal,
        );
  const { seconds, wav } = await r.json();
  const timed = parseStory({
    ...story,
    scenes: story.scenes.map((s, i) => ({ ...s, seconds: seconds[i] })),
  });
  return {
    story: timed,
    blob: new Blob([Uint8Array.from(atob(wav), (c) => c.charCodeAt(0))], { type: 'audio/wav' }),
  };
}
export async function readDocument(blob: Blob, progress: (n: number, total: number) => void) {
  const [{ readPdf }, pdf, worker] = await Promise.all([
    import('../core/extract.ts'),
    import('pdfjs-dist/legacy/build/pdf.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url'),
  ]);
  pdf.GlobalWorkerOptions.workerSrc = worker.default;
  return readPdf(pdf, new Uint8Array(await blob.arrayBuffer()), progress);
}
