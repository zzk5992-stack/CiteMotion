/**
 * Reproduce the counts without uploading PDFs or writing captions or page pixels.
 * The first run uses an original vector fixture whose exact rectangles are known.
 */
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import * as pdf from 'pdfjs-dist/legacy/build/pdf.mjs';
import { createCanvas } from '@napi-rs/canvas';
import { digest, maxBytes } from '../src/core/extract.ts';
import { scanFigures } from '../src/core/gallery.ts';
import { examplePdf } from '../src/core/example.ts';
import type { Region } from '../src/core/story.ts';
const first = [
  '1412.6980v1',
  '1511.06434v1',
  '1603.02754v1',
  '1907.11692v1',
  '2002.05709v1',
  '2305.14314v1',
];
const later = ['1512.03385v1', '1706.03762v1', '1810.04805v1'];
const target = [
  [46, 328, 520, 226],
  [46, 195, 520, 217],
  [46, 542, 520, 115],
].map(([x, y, w, h]) => ({ x: x / 612, y: y / 792, w: w / 612, h: h / 792 }));
function iou(a: Region, b: Region) {
  const width = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const height = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  const intersection = width * height;
  return intersection / (a.w * a.h + b.w * b.h - intersection);
}
const [folder, second] = process.argv.slice(2);
const data = [];
for (const id of ['sample', ...(folder ? first : []), ...(second ? later : [])]) {
  const file = join(first.includes(id) ? folder : (second ?? '.'), id + '.pdf');
  if (id !== 'sample' && (await stat(file)).size > maxBytes) throw new Error('PDF above size limit');
  const bytes = id === 'sample' ? examplePdf() : new Uint8Array(await readFile(file));
  const sha256 = await digest(bytes);
  const figures = await scanFigures(
    pdf,
    bytes,
    sha256,
    (w, h) => createCanvas(w, h) as unknown as HTMLCanvasElement,
  );
  data.push({
    id,
    sha256,
    figures: figures.filter((i) => !i.table).length,
    tables: figures.filter((i) => i.table).length,
    ...(id === 'sample'
      ? { iou: target.map((r, i) => Number((figures[i] ? iou(r, figures[i].figure) : 0).toFixed(4))) }
      : {}),
  });
}
console.log(JSON.stringify(data, null, 2));
