import { pageLines, clean, maxPages, digest, checkPdf, pdfAssets, type PdfReader } from './extract.ts';
import { rasterPage, type PageFactory, type PageImage } from './figures.ts';
import { regionSchema, type Evidence, type Paper, type Region } from './story.ts';

type Line = { text: string; x: number; right: number; top: number; bottom: number; h: number };
type Anchor = {
  page: number;
  label: string;
  title: string;
  table: boolean;
  left: number;
  right: number;
  start: number;
  end: number;
  above: number;
  below: number;
  caption: Line[];
  upperLimit: number;
  lowerLimit: number;
};
export type Candidate = { page: number; label: string; text: string; figure: Region; table: boolean };
export type Suggestion = Candidate & { thumbnail: PageImage };
type Pixels = { width: number; height: number; data: Uint8ClampedArray };
const heading =
  /^((?:(?:fig(?:ure)?\.?|table)\s*(?:[A-Z]?\d+(?:\.\d+)?|[IVX]{1,5})|[图表]\s*[\d一二三四五六七八九十]+))\s*(?:[.:：。](?:\s*|$)|(?<=[一二三四五六七八九十\d])\s+(?=[\u3400-\u9fff]))/i;
const clamp = (v: number, low = 0, high = 1) => Math.max(low, Math.min(v, high));
const letters = (s: string) => (s.match(/[\p{L}]/gu) ?? []).length;
const cellLabels = (line: Line) => {
  const words = line.text.match(/[A-Za-z][\w-]*/g) ?? [];
  return (
    (line.text.match(/\d+\.\d+%?/g)?.length ?? 0) >= 2 ||
    (words.length >= 3 &&
      words.filter((word) => /^[A-Z]/.test(word)).length >= words.length * 0.67 &&
      !/[.?!]$/.test(line.text))
  );
};
const paragraph = (line: Line) =>
  letters(line.text) >= 23 &&
  letters(line.text) > line.text.length * 0.52 &&
  !/^\(?[a-f]\)\s/i.test(line.text) &&
  !cellLabels(line);

/** Infer column boundaries in normalized, top-down page coordinates. Figure
 * captions are below the art. Table captions can be on either side. */
export function anchors(lines: ReturnType<typeof pageLines>, view: number[], page: number): Anchor[] {
  const [x, y, x2, y2] = view;
  if (!(x2 > x && y2 > y)) return [];
  const rows: Line[] = lines
    .slice(0, 1800)
    .map((v) => ({
      text: v.text,
      x: (v.x - x) / (x2 - x),
      right: (v.right - x) / (x2 - x),
      h: v.h / (y2 - y),
      top: (y2 - v.y - v.h * 0.84) / (y2 - y),
      bottom: (y2 - v.y + v.h * 0.23) / (y2 - y),
    }))
    .filter(
      (v) =>
        Number.isFinite(v.top) && v.h > 0 && v.h < 0.09 && v.x >= 0 && v.right > v.x && v.bottom < 1,
    );
  const heads = rows.filter(
    (l) => heading.test(l.text) && l.h >= 0.006 && l.top > 0.035 && l.bottom < 0.955,
  );
  const out: Anchor[] = [];
  for (const top of heads.slice(0, 14)) {
    const match = heading.exec(top.text)!;
    const table = /^(?:table|表)/i.test(match[1]);
    const middle = (top.x + top.right) / 2;
    let left = 0.037,
      right = 0.963;
    const sideBySide = heads
      .filter(
        (q) =>
          q !== top &&
          Math.abs(q.top - top.top) < 0.026 &&
          (q.right <= top.x + 0.008 || q.x >= top.right - 0.008),
      )
      .sort((a, b) => Math.abs(a.x - top.x) - Math.abs(b.x - top.x))[0];
    const prose = rows.filter(paragraph);
    const side =
      prose.filter((q) => q.x < 0.245 && q.right < 0.52 && q.right > 0.37).length >= 3 &&
      prose.filter((q) => q.x > 0.46 && q.x < 0.62 && q.right > 0.75).length >= 3;
    if (side && top.right < 0.515 && middle < 0.41) right = 0.495;
    else if (side && top.x > 0.476 && middle > 0.59) left = 0.505;
    else if (sideBySide) {
      if (sideBySide.x > top.x) right = clamp((top.right + sideBySide.x) / 2, 0.31, 0.67);
      else left = clamp((sideBySide.right + top.x) / 2, 0.31, 0.67);
    } else if (side || middle < 0.345 || middle > 0.655) {
      if (top.right < 0.515 && middle < 0.4) right = 0.495;
      if (top.x > 0.475 && middle > 0.6) left = 0.505;
    }
    // Margins can be asymmetric. Prefer the gutter between long lines
    // of neighboring text and the caption over a hard-coded half page.
    if (left > 0.3 || right < 0.7) {
      for (const q of prose) {
        if (Math.abs(q.top - top.top) > 0.36 || q.right - q.x < 0.19) continue;
        if (left > 0.3 && q.x < 0.3 && q.right < Math.min(0.565, top.x - 0.006))
          left = Math.max(left, q.right + 0.004);
        if (right < 0.7 && q.right > 0.7 && q.x > Math.max(0.435, top.right + 0.006))
          right = Math.min(right, q.x - 0.004);
      }
    }
    const width = right - left;
    const column = rows.filter((q) => q.right > left + width * 0.04 && q.x < right - width * 0.04);
    let last = top;
    const body = [top.text];
    const caption = [top];
    for (let j = 1; j < 8; j++) {
      if (
        /[.?!。？！]$/.test(last.text) &&
        !/e\.g\.$|i\.e\.$|et al\.$/i.test(last.text) &&
        body.join(' ').length > 20
      )
        break;
      const next = column.find(
        (q) =>
          q.top > last.top + top.h * 0.67 &&
          q.top <= last.top + top.h * 1.42 &&
          Math.abs(q.h - top.h) < top.h * 0.15 &&
          Math.abs(q.x - top.x) < 0.046 &&
          !heading.test(q.text) &&
          q.right <= right + 0.04,
      );
      if (
        !next ||
        (table &&
          (Math.abs(next.h - top.h) > top.h * 0.012 ||
            (last.right - last.x < width * 0.5 &&
              last.right < top.right - 0.01 &&
              !/[-‐]$/.test(last.text)))) ||
        (cellLabels(next) && !/[.?!]$/.test(next.text) && !/[-‐]$/.test(last.text))
      )
        break;
      body.push(next.text);
      caption.push(next);
      last = next;
    }
    const title = clean(body.join('\n').replace(/([a-z])-\n([a-z])/g, '$1$2'));
    if (
      title.length < match[0].length + 5 ||
      title.length > 800 ||
      letters(title.slice(match[0].length)) < 4
    )
      continue;
    // Avoid including page furniture, prose or adjacent captions. Narrow labels
    // and numbers inside a plot should not become artificial paragraph stops.
    let above = Math.max(0.048, top.top - (table ? 0.54 : 0.86)),
      below = Math.min(0.95, last.bottom + 0.54);
    // Repeated running titles and the title/author block often cross
    // the gutter. They may be typeset in precisely the same face as labels.
    for (const q of column) {
      if (q.bottom >= top.top) continue;
      if (
        (q.top < 0.073 &&
          q.x > 0.17 &&
          q.right < 0.87 &&
          q.text.length > 31 &&
          q.x < 0.42 &&
          q.right > 0.58) ||
        (page === 1 &&
          q.top < 0.206 &&
          q.x < 0.32 &&
          q.right > 0.68 &&
          (q.h >= 0.015 || (q.text.length > 34 && cellLabels(q))))
      ) {
        above = Math.max(above, q.bottom + 0.009);
      }
    }
    let upperLimit = above,
      lowerLimit = below;
    for (const q of column) {
      if (!heading.test(q.text)) continue;
      if (q.bottom < top.top) upperLimit = Math.max(upperLimit, q.bottom + 0.002);
      if (q.top > last.bottom) lowerLimit = Math.min(lowerLimit, q.top - 0.002);
    }
    const blockers = column.filter(
      (q) =>
        heading.test(q.text) ||
        (paragraph(q) &&
          q.right - q.x > width * 0.39 &&
          q.h > 0.0105 &&
          (q.text.length >= 37 || q.right - q.x > width * 0.68)) ||
        (/^\d+(?:\.\d+)+\.? +[A-Z]/.test(q.text) && !/\d%|\d\.\d+.*\d\.\d/.test(q.text)) ||
        (q.h >= 0.015 &&
          letters(q.text) >= 5 &&
          /^(?:\d+(?:\.\d+)*\.? +|[A-Z][a-z]{2,} +[A-Z])/.test(q.text)) ||
        (q.top < 0.105 && /conference|published|review|under review|arxiv|accepted/i.test(q.text)),
    );
    // Include the last short line of a paragraph.
    const prior = blockers.filter((prev) => paragraph(prev) && !heading.test(prev.text));
    for (const q of column) {
      if (
        q.bottom < top.top &&
        q.h > 0.0106 &&
        letters(q.text) > 1 &&
        !cellLabels(q) &&
        prior.some(
          (prev) =>
            prev.bottom < q.top &&
            q.top - prev.bottom < q.h * 0.45 &&
            Math.abs(prev.x - q.x) < 0.029 &&
            Math.abs(prev.h - q.h) < 0.001,
        )
      )
        blockers.push(q);
    }
    for (const q of blockers) {
      if (q.bottom < top.top) above = Math.max(above, q.bottom + 0.002);
      if (q.top > last.bottom) below = Math.min(below, q.top - 0.002);
    }
    const label = match[1].trim().replace(/\s+/g, ' ');
    out.push({
      page,
      label,
      table,
      title,
      left,
      right,
      start: top.top - 0.002,
      end: last.bottom + 0.002,
      above,
      below,
      caption,
      upperLimit,
      lowerLimit,
    });
  }
  return out;
}

function inkBox(pix: Pixels, l: number, r: number, t: number, b: number, up: boolean) {
  const { width, height, data } = pix;
  if (b - t < 0.031) return;
  const x1 = Math.floor(l * width),
    x2 = Math.floor(r * width);
  const y1 = Math.ceil(t * height),
    y2 = Math.floor(b * height);
  let lo = width,
    hi = 0,
    top = height,
    bottom = 0,
    ink = 0,
    rules = 0;
  let gap = 0,
    seen = false;
  const rows: number[] = [];
  const whites: { from: number; to: number }[] = [];
  for (let z = 0; z < y2 - y1; z++) {
    const y = up ? y2 - z - 1 : y1 + z;
    let start = width,
      end = 0,
      colored = 0,
      run = 0,
      longest = 0;
    for (let x = x1; x < x2; x++) {
      const pos = (y * width + x) * 4;
      if (data[pos + 3] > 120 && Math.min(data[pos], data[pos + 1], data[pos + 2]) < 218) {
        start = Math.min(start, x);
        end = x;
        colored++;
        longest = Math.max(longest, ++run);
      } else run = 0;
    }
    if (colored < 2) {
      if (++gap > height * (seen ? 0.039 : 0.066)) break;
      continue;
    }
    if (gap > height * 0.011 && seen)
      whites.push(up ? { from: y + 1, to: y + gap } : { from: y - gap, to: y - 1 });
    if (longest > (x2 - x1) * 0.29) {
      rules++;
      rows.push(y);
    }
    gap = 0;
    seen = true;
    lo = Math.min(start, lo);
    hi = Math.max(end, hi);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
    ink += colored;
  }
  if (hi - lo < width * 0.11 || bottom - top < height * 0.029 || ink < 360) return;
  const pad = 4;
  const distance = up ? y2 - bottom : top - y1;
  const lineGroups = rows.filter((row, i) => !i || Math.abs(rows[i - 1] - row) >= 3).length;
  const first = Math.min(...rows),
    last = Math.max(...rows);
  if (lineGroups >= 3 && last - first > height * 0.03) {
    // A table followed by a diagram is usually bounded by multiple horizontal rules.
    if (up && bottom - last > height * 0.054 && last - top > height * 0.04) top = last + pad + 1;
    if (!up && bottom - last > height * 0.026 && first - top < height * 0.04) bottom = last;
  }
  const x = clamp(lo - pad, x1, x2),
    y = clamp(top - pad, y1, y2);
  const region = regionSchema.safeParse({
    x: x / width,
    y: y / height,
    w: (clamp(hi + pad + 1, x1, x2) - x) / width,
    h: (clamp(bottom + pad + 1, y1, y2) - y) / height,
  });
  if (!region.success) return;
  return { region: region.data, rules, lineGroups, ink, distance, whites };
}

// Group thin horizontal rules with aligned ends, starting at the caption.
// Unlike a prose detector this can retain long subheadings inside tables.
function ruledTable(pix: Pixels, a: Anchor, up: boolean) {
  const { width, height, data } = pix;
  const x1 = Math.floor(a.left * width),
    x2 = Math.floor(a.right * width);
  // A ruled table can touch the caption baseline. A header set in
  // matching type can also masquerade as an extra line of the caption.
  const origin = up ? Math.floor(a.start * height) : Math.floor((a.caption[0].bottom - 0.003) * height);
  const near = up ? origin : Math.ceil(a.end * height);
  const step = up ? -1 : 1;
  const distance = (y: number) => Math.max(0, step * (y - near));
  const limit = up ? Math.ceil(a.upperLimit * height) : Math.floor(a.lowerLimit * height);
  const groups: { x: number; right: number; y: number; thickness: number }[] = [];
  const minWidth = (x2 - x1) * 0.39;
  for (let y = origin; up ? y > limit : y < limit; y += step) {
    if (!groups.length && distance(y) > height * 0.055) return;
    let from = x1,
      bestX = x1,
      longest = 0;
    for (let x = x1; x <= x2; x++) {
      const pos = (y * width + x) * 4;
      if (x !== x2 && data[pos + 3] > 180) {
        // Skip light colored background bands and page decorations.
        const dark = Math.min(data[pos], data[pos + 1], data[pos + 2]);
        const light = Math.max(data[pos], data[pos + 1], data[pos + 2]);
        if (light < 228 && (dark < 180 || light - dark <= 4)) continue;
      }
      if (x - from > longest) {
        longest = x - from;
        bestX = from;
      }
      from = x + 1;
    }
    if (longest < minWidth) continue;
    const last = groups.at(-1);
    if (last && Math.abs(last.y - y) === last.thickness) {
      last.thickness++;
      continue;
    }
    groups.push({ x: bestX, right: bestX + longest, y, thickness: 1 });
  }
  const lines = groups.filter((g) => g.thickness <= 4);
  const first = lines[0];
  if (!first || distance(first.y) > height * 0.055) return;
  let last = first;
  for (const line of lines.slice(1)) {
    if (Math.abs(line.y - last.y) > height * 0.27) break;
    if (Math.abs(first.x - line.x) < width * 0.012 && Math.abs(first.right - line.right) < width * 0.012)
      last = line;
  }
  if (Math.abs(first.y - last.y) < height * 0.029) return;
  // A column can extend slightly past the inferred gutter. Only follow
  // a contiguous rule, never stray into neighboring text or graphics.
  const dark = (x: number) => {
    const pos = (first.y * width + x) * 4;
    return data[pos + 3] > 180 && Math.max(data[pos], data[pos + 1], data[pos + 2]) < 228;
  };
  let l = first.x,
    r = first.right;
  while (l > 1 && l > x1 - width * 0.024 && dark(l - 1)) l--;
  while (r < width - 1 && r < x2 + width * 0.024 && dark(r)) r++;
  if (l >= x1) l = Math.max(x1, l - 4);
  if (r <= x2) r = Math.min(x2, r + 4);
  const t = up ? Math.max(last.y - 5, limit) : first.y;
  const b = Math.min((up ? first : last).y + 6, up ? origin : limit);
  const region = regionSchema.safeParse({
    x: l / width,
    y: t / height,
    w: (r - l) / width,
    h: (b - t) / height,
  });
  if (region.success) {
    const text = up
      ? a.title
      : clean(
          a.caption
            .filter((q, i) => i === 0 || (q.top + q.bottom) * 0.5 * height < first.y)
            .map((q) => q.text)
            .join('\n')
            .replace(/([a-z])-\n([a-z])/g, '$1$2'),
        );
    return { region: region.data, distance: distance(first.y), text };
  }
}

export function locate(anchor: Anchor, pix: Pixels): Candidate | undefined {
  const { page, label, title, table, left, right, start, end, above, below } = anchor;
  if (table) {
    const previous = ruledTable(pix, anchor, true);
    const next = ruledTable(pix, anchor, false);
    const best = next && (!previous || next.distance <= previous.distance) ? next : previous;
    if (best) return { page, label, table, text: best.text, figure: best.region };
  }
  const upper = inkBox(pix, left, right, above, start, true);
  const lower = table ? inkBox(pix, left, right, end, below, false) : undefined;
  const score = (q: NonNullable<typeof upper>) => Math.min(q.lineGroups, 2) * 5 - q.distance;
  const best = table && lower && (!upper || score(lower) >= score(upper)) ? lower : upper;
  if (!best || (!table && best.region.h < 0.044) || (table && best.lineGroups < 1)) return;
  return { page, label, table, text: title, figure: best.region };
}
function overlap(a: Region, b: Region) {
  const w = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const h = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return (w * h) / Math.min(a.w * a.h, b.w * b.h);
}
/** Two captions cannot both own a block. Look for a clear white gutter. When
 * no reliable split exists, offer neither rather than pairing the wrong plots. */
export function proposals(hints: Anchor[], pix: Pixels) {
  const rows = hints.map((hint) => ({ hint, card: locate(hint, pix) }));
  const skip = new Set<number>();
  for (const [i, a] of rows.entries())
    for (const [j, b] of rows.entries()) {
      if (j <= i || !a.card || !b.card || overlap(a.card.figure, b.card.figure) < 0.66) continue;
      const [first, second] = a.hint.start < b.hint.start ? [a, b] : [b, a];
      const [earlier, later] = first === a ? [i, j] : [j, i];
      const l = Math.max(first.hint.left, second.hint.left);
      const r = Math.min(first.hint.right, second.hint.right);
      const { end } = first.hint,
        { start } = second.hint;
      const zone = inkBox(pix, l, r, end, start, false);
      const gutters =
        zone?.whites
          .filter((q) => q.from / pix.height > end + 0.036 && q.to / pix.height < start - 0.044)
          .sort((a, b) => b.to - b.from - (a.to - a.from)) ?? [];
      if (first.hint.table && !second.hint.table && gutters.length) {
        const split = ((gutters[0].from + gutters[0].to) * 0.5) / pix.height;
        first.card = locate(
          {
            ...first.hint,
            above: first.hint.start,
            below: split,
            upperLimit: first.hint.start,
            lowerLimit: split,
          },
          pix,
        );
        second.card = locate({ ...second.hint, above: split }, pix);
      } else if (first.hint.table && second.hint.table) {
        // Captions below two consecutive tables sometimes both pick the
        // second box. If only one can move to an unused, independently
        // ruled table on its other side, keep the two distinct matches.
        const free = (candidate: ReturnType<typeof ruledTable>) =>
          candidate &&
          !rows.some((row) => row.card && overlap(row.card.figure, candidate.region) >= 0.66)
            ? candidate
            : undefined;
        const previous = free(ruledTable(pix, first.hint, true));
        const next = free(ruledTable(pix, second.hint, false));
        if (previous && !next) {
          first.card = { ...first.card!, figure: previous.region, text: previous.text };
          continue;
        }
        if (next && !previous) {
          second.card = { ...second.card!, figure: next.region, text: next.text };
          continue;
        }
        const y = first.card!.figure.y;
        const d1 = Math.abs(y - end),
          d2 = Math.abs(start - y - first.card!.figure.h);
        if (Math.abs(d1 - d2) < 0.004) {
          skip.add(i);
          skip.add(j);
        } else skip.add(d1 < d2 ? later : earlier);
      } else {
        skip.add(i);
        skip.add(j);
      }
    }
  return rows.flatMap((row, i) => (!skip.has(i) && row.card ? [row.card] : []));
}
export async function scanFigures(
  pdf: PdfReader,
  bytes: Uint8Array,
  expected: string,
  make: PageFactory,
  signal?: AbortSignal,
  progress?: (n: number, total: number) => void,
) {
  checkPdf(bytes);
  if ((await digest(bytes)) !== expected) throw new Error('PDF checksum mismatch. / PDF 指纹不符。');
  const task = pdf.getDocument({
    data: bytes.slice(),
    cMapUrl: pdfAssets('cmaps'),
    cMapPacked: true,
    standardFontDataUrl: pdfAssets('standard_fonts'),
    wasmUrl: pdfAssets('wasm'),
    verbosity: 0,
    disableFontFace: true,
    disableStream: true,
    disableAutoFetch: true,
    enableXfa: false,
    useWorkerFetch: false,
    maxImageSize: 20_000_000,
  });
  task.onPassword = () => {
    void task.destroy();
  };
  const bank: Suggestion[] = [];
  try {
    const doc = await task.promise;
    const count = Math.min(doc.numPages, maxPages);
    for (let n = 1; n <= count && bank.length < 24; n++) {
      signal?.throwIfAborted();
      progress?.(n, count);
      const page = await doc.getPage(n);
      if (page.rotate !== 0) {
        page.cleanup();
        continue;
      }
      const content = await page.getTextContent();
      const lines = pageLines(
        content.items.filter(
          (a): a is Extract<(typeof content.items)[number], { str: string }> => 'str' in a,
        ),
      );
      const found = anchors(lines, page.view, n);
      if (found.length) {
        const full = await rasterPage(page, make, signal, 1040);
        const raster = (full.image as HTMLCanvasElement).getContext('2d')!;
        const pix = raster.getImageData(0, 0, full.width, full.height);
        for (const card of proposals(found, pix)) {
          if (bank.length >= 24 || bank.some((s) => s.page === n && s.label === card.label)) continue;
          const { x, y, w, h } = card.figure;
          const ratio = Math.min(1, 520 / (full.width * w), 390 / (full.height * h));
          const width = Math.round(w * full.width * ratio),
            height = Math.round(h * full.height * ratio);
          const image = make(width, height);
          image
            .getContext('2d')!
            .drawImage(
              full.image,
              x * full.width,
              y * full.height,
              w * full.width,
              h * full.height,
              0,
              0,
              width,
              height,
            );
          bank.push({ ...card, thumbnail: { image, width, height, cropped: true } });
        }
      }
      page.cleanup();
      if (lines.some((row) => /^(?:\d+\.?\s+)?(?:References|Bibliography|参考文献)$/i.test(row.text)))
        break;
    }
    return bank;
  } finally {
    await task.destroy();
  }
}
export function withFigures(paper: Paper, figures: Candidate[], preserve = true) {
  if (!paper.sha256 || figures.length < 1 || figures.length > 24)
    throw new Error('No figures or original PDF. / 找不到图表或原始 PDF。');
  const evidence = preserve ? paper.evidence.filter((e) => !e.figure).slice(0, 36 - figures.length) : [];
  const occupied = new Set(evidence.map((e) => e.id));
  const ids: number[] = [];
  for (const entry of figures) {
    let id = 1;
    while (occupied.has(id)) id++;
    occupied.add(id);
    const e: Evidence = {
      id,
      page: entry.page,
      label: entry.label + ' · p. ' + entry.page,
      kind: 'passage',
      text: entry.text,
      figure: entry.figure,
    };
    ids.push(id);
    evidence.push(e);
  }
  return { paper: { ...paper, evidence }, picks: ids };
}
