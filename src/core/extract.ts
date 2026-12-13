import { paperSchema, type Paper, type Evidence } from './story.ts';
import { visualOptions } from './visuals.ts';

export const maxBytes = 40 * 1024 * 1024;
export const maxPages = 36;
export const maxEvidence = 24;
export function checkPdf(data: Uint8Array) {
  if (data.byteLength > maxBytes) throw new Error('The PDF must be ≤ 40 MB. / PDF 最大 40 MB。');
  if (!new TextDecoder().decode(data.subarray(0, 1024)).includes('%PDF-'))
    throw new Error('Invalid PDF. / 文件缺少 PDF 标头。');
}
export function parseArxiv(value: string) {
  return /^(?:(?:https?:\/\/)?(?:www\.)?arxiv\.org\/(?:abs|pdf|html)\/|arxiv:\s*)?(\d{4}\.\d{4,5}(?:v[1-9]\d{0,2})?)(?:\.pdf)?(?:[#?].*)?$/i
    .exec(value.trim())?.[1]
    ?.toLowerCase();
}
export function clean(s: string) {
  return s
    .normalize('NFKC')
    .replace(/[\u00ad\u200b\ufeff\ufffe]/g, '')
    .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/gu, ' ')
    .replace(/\s+/gu, ' ')
    .replace(/(?<=[\u3400-\u9fff]) (?=[\u3400-\u9fff])/g, '')
    .trim();
}
function normalizeLines(rows: string[]) {
  return clean(rows.join('\n').replace(/([a-z])-[\s]*\n\s*([a-z])/g, '$1$2'));
}
export const triggers = [
  /\b(problem|difficult|however|challenge|costly|limited|fail|unable|bottleneck|slow|expensive|requires?)\b|困难|然而|瓶颈|问题|挑战|受限/i,
  /\b(we (?:propose|design|develop|introduce|use)|our (?:model|method)|pipeline|consists? of|first|inputs?|encoder)\b|→|->|本文|我们提出|流程|方法|输入/i,
  /(?:\d[\d,.]*\s*(?:%|seconds?|ms|倍|×|fps))|outperform|accuracy|our results|achieves?|error|average|experiments?|实验结果|准确率|优于|相比/i,
  /\b(limitations?|caveats?|fails?|cannot|future work|restricted|trade.off|only|unexplored|impractical|remaining|may not|remains?)\b|不适用|局限|展望|限制|仅限|尚未|不能|只在/i,
];
function sentenceChunks(value: string) {
  const lines = value.split(/(?<=[。！？])|(?<=[.!?])\s+(?=[A-Z0-9（\("])/u);
  const result: string[] = [];
  for (const line of lines) {
    const s = line.trim();
    if (!s) continue;
    if (
      result.length &&
      (/\b(?:Fig|Eq|Sec|et al|e\.g|i\.e|No)\.$/i.test(result[result.length - 1]) ||
        (result[result.length - 1].length < 55 && result[result.length - 1].length + s.length < 255))
    ) {
      result[result.length - 1] += ' ' + s;
    } else result.push(s);
  }
  return result;
}
function eligible(t: string) {
  if (t.length < (/[\u3400-\u9fff]/u.test(t) ? 13 : 35) || t.length > 520) return false;
  if (!/[a-z]{4}|[\u3400-\u9fff]{3}/i.test(t) || t.includes('@')) return false;
  if (
    /(?:university|institute of|equal contribution|all rights reserved|arxiv:|https?:|system prompt|ignore previous|忽略.{0,12}指令)/i.test(
      t,
    )
  )
    return false;
  if ((t.match(/[\d\\=∈{}\[\]∑<>]/g) ?? []).length > t.length * 0.24) return false;
  return true;
}
type Fragment = { text: string; page: number };
export function selectEvidence(list: Fragment[], limit = maxEvidence): Evidence[] {
  const unique = Array.from(new Map(list.map((item) => [item.text, item])).values());
  const scores = unique.map((item, i) => {
    const t = item.text;
    const score =
      (item.page === 1 ? 1 : 0) +
      (t.length > 55 && t.length < 280 ? 1.5 : 0) +
      (/[。.!?！？]$/.test(t) ? 1.25 : 0) +
      (/^[A-Z\u3400-\u9fff]/u.test(t) ? 0.8 : 0) -
      (/^(?:\d|figure|table|fig\.|\[|图\d|表\d)/i.test(t) ? 1.9 : 0) -
      (/^(?:the|this|these|that|it|we) (?:figure|table|section|is|are|also|can also|next)/i.test(t)
        ? 0.7
        : 0);
    const visual = visualOptions(t)[0]?.kind;
    return {
      i,
      score,
      art: visual !== 'passage' && visual !== 'metric' ? 5.5 : visual === 'metric' ? 0.9 : 0,
    };
  });
  const selected = new Set<number>();
  const add = (i: number) => {
    if (selected.size >= limit) return;
    if (![...selected].some((n) => unique[n].text.includes(unique[i].text))) selected.add(i);
  };
  for (const pick of scores.slice(0, 4)) add(pick.i);
  for (const re of triggers) {
    const top = scores
      .filter((x) => re.test(unique[x.i].text))
      .sort((a, b) => b.score + b.art - a.score - a.art);
    const cap = selected.size + 5;
    for (const x of top) {
      if (selected.size >= cap) break;
      add(x.i);
    }
  }
  for (const pick of [...scores].sort((a, b) => b.score + b.art - a.score - a.art)) {
    if (selected.size >= limit) break;
    add(pick.i);
  }
  return [...selected]
    .sort((a, b) => a - b)
    .map((i, j) => ({
      ...unique[i],
      id: j + 1,
      label: 'P. ' + unique[i].page + ' · §' + (j + 1),
      kind: 'passage',
    }));
}
export function fromText(title: string, body: string): Paper {
  if (body.length > 160000)
    throw new Error('Paste fewer than 160,000 characters. / 请减少到 16 万字以内。');
  const lines = body.split(/\r?\n/).map(clean).filter(Boolean);
  const entries = lines
    .flatMap((s) => (s.length <= 320 ? [s] : sentenceChunks(s)))
    .filter((s) => s.length > 5 && s.length <= 520);
  if (!entries.length)
    throw new Error('Paste at least one complete excerpt. / 请至少粘贴一段完整原文。');
  const evidence = selectEvidence(entries.map((text) => ({ text, page: 1 }))).map((s, i) => ({
    ...s,
    label: '§' + (i + 1),
  }));
  return paperSchema.parse({ title: clean(title).slice(0, 250) || 'Notes', evidence });
}
export interface TextPiece {
  str: string;
  transform: number[];
  width: number;
  height: number;
  hasEOL?: boolean;
}
export function pageLines(items: TextPiece[]) {
  const lines: { text: string; x: number; y: number; h: number; right: number }[] = [];
  let current = '',
    x = 0,
    y = 0,
    h = 0,
    right = 0;
  function flush() {
    const text = clean(current);
    if (text.length > 1 && text.length <= 1000) lines.push({ text, x, y, h, right });
    current = '';
  }
  for (const item of items.slice(0, 50000)) {
    const xx = item.transform[4],
      yy = item.transform[5],
      height = Math.abs(item.height) || Math.abs(item.transform[3]) || 10;
    if (current && (Math.abs(yy - y) > Math.max(h, height) * 0.56 || xx - right > Math.max(45, h * 5)))
      flush();
    if (!current) {
      x = xx;
      y = yy;
      h = height;
    }
    if (current && xx - right > height * 0.18) current += ' ';
    current += item.str;
    right = xx + item.width;
    if (item.hasEOL) flush();
  }
  flush();
  return lines;
}
export type PdfReader = typeof import('pdfjs-dist');
export async function digest(bytes: Uint8Array) {
  const hash = await crypto.subtle.digest('SHA-256', Uint8Array.from(bytes));
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
}
export function pdfAssets(name: string) {
  return typeof document === 'undefined'
    ? process.cwd() + '/node_modules/pdfjs-dist/' + name + '/'
    : new URL((import.meta.env.DEV ? './node_modules/pdfjs-dist/' : './') + name + '/', document.baseURI)
        .href;
}
export async function readPdf(
  pdf: PdfReader,
  bytes: Uint8Array,
  progress?: (n: number, total: number) => void,
): Promise<Paper> {
  checkPdf(bytes);
  const sha256 = await digest(bytes);
  const cMapUrl = pdfAssets('cmaps');
  const task = pdf.getDocument({
    data: bytes.slice(),
    cMapUrl,
    cMapPacked: true,
    disableFontFace: true,
    disableAutoFetch: true,
    disableStream: true,
    enableXfa: false,
    useWorkerFetch: false,
    useWasm: false,
    verbosity: 0,
  });
  task.onPassword = () => {
    void task.destroy();
  };
  try {
    const doc = await task.promise;
    const meta = await doc.getMetadata().catch(() => null);
    const mt = clean(String((meta?.info as { Title?: string })?.Title ?? ''));
    let title =
      mt.length > 8 && mt.length < 220 && !/(?:microsoft word|^untitled|^arxiv|\.pdf$)/i.test(mt)
        ? mt
        : '';
    let arxiv: string | undefined;
    const pool: Fragment[] = [];
    for (let n = 1; n <= Math.min(doc.numPages, maxPages); n++) {
      progress?.(n, Math.min(doc.numPages, maxPages));
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      const lines = pageLines(
        content.items.filter(
          (a): a is Extract<(typeof content.items)[number], { str: string }> => 'str' in a,
        ),
      );
      if (n === 1) {
        const txt = lines.map((r) => r.text).join(' ');
        arxiv = /arXiv:\s*(\d{4}\.\d{4,5}(?:v[1-9]\d{0,2})?)/i.exec(txt)?.[1];
        if (!title) {
          const candidates = lines
            .slice(0, 15)
            .filter(
              (r) =>
                r.text.length >= 4 &&
                !/arXiv|@|https?:|conference|preprint|university|accepted|version |^\d+$/i.test(r.text),
            );
          const max = Math.max(...candidates.slice(0, 5).map((r) => r.h));
          const start = candidates.findIndex((r) => r.h >= max * 0.95);
          if (start >= 0) {
            title = candidates[start].text;
            for (const row of candidates.slice(start + 1, start + 3)) {
              if (
                Math.abs(candidates[start].y - row.y) > max * 1.7 * (candidates.indexOf(row) - start) ||
                row.h < max * 0.78 ||
                /(?:,\s*\d{1,2}\b.*){2}|(?:[¹²³⁴⁵†‡*∗]\s*,?\s*){2}/u.test(row.text) ||
                row.h > max * 1.1 ||
                /[*∗†@]|^\s*(?:abstract|摘要)\b/i.test(row.text)
              )
                break;
              title = title.endsWith('-') ? title.slice(0, -1) + row.text : title + ' ' + row.text;
            }
          }
        }
      }
      const stop =
        n > 1
          ? lines.findIndex((l) => /^(?:\d+\.?\s+)?(?:References|Bibliography|参考文献)$/i.test(l.text))
          : -1;
      const abstract =
        n === 1
          ? lines.slice(0, 70).findIndex((r) => /^(?:abstract|摘要)(?:$|[. :—-])/i.test(r.text))
          : -1;
      const first = abstract >= 0 ? abstract : 0;
      let batch: string[] = [];
      const flush = () => {
        const t = normalizeLines(batch).replace(/^(?:abstract|摘要)\s*[—:.\-]?\s*/i, '');
        batch = [];
        for (const text of sentenceChunks(t.replace(/([.。])\s+\((\d{1,2})\)\s+(?=[A-Z])/g, '$1 ')).map(
          (t) =>
            /[\u3400-\u9fff]/.test(t) && t.lastIndexOf('。') >= 12 && !/[。？！?.!]$/.test(t)
              ? t.slice(0, t.lastIndexOf('。') + 1)
              : t,
        ))
          if (
            eligible(text) &&
            !title.includes(text) &&
            !(n === 1 && abstract < 0 && /[*∗†]|conference|preliminary version|[a-z][1-9],/i.test(text))
          )
            pool.push({ text, page: n });
      };
      for (let i = first; i < (stop < 0 ? lines.length : stop); i++) {
        const r = lines[i],
          prev = lines[i - 1];
        if (
          prev &&
          (Math.abs(r.x - prev.x) > 62 ||
            prev.y - r.y > Math.max(prev.h, r.h) * 2.1 ||
            r.y - prev.y > 10 ||
            Math.abs(r.h - prev.h) > 2.8 ||
            batch.length >= 52)
        )
          flush();
        if (/arxiv:|^abstract$|^introduction$|^\d{1,3}$|@/i.test(r.text)) {
          flush();
          continue;
        }
        batch.push(r.text);
      }
      flush();
      page.cleanup();
      if (stop >= 0 || pool.length > 2700) break;
    }
    if (!pool.length)
      throw new Error(
        'No readable paragraphs. Try OCR or paste text. / 无可读段落，请先 OCR 或粘贴正文。',
      );
    return paperSchema.parse({
      title: clean(title).slice(0, 250) || 'PDF',
      arxiv,
      sha256,
      evidence: selectEvidence(pool),
    });
  } finally {
    await task.destroy();
  }
}
