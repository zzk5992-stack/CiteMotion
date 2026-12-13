/**
 * A tiny, original vector document used by the browser demo and the end-to-end tests.
 * ASCII-only, byte-stable across platforms, with no external fonts, files or research claims.
 */
export function examplePdf() {
  const ink = '.08 .17 .14',
    green = '.10 .40 .28',
    lime = '.78 .94 .48',
    muted = '.3 .38 .35';
  const list: string[] = [];
  const text = (x: number, y: number, size: number, words: string, color = ink, face = 'F1') => {
    list.push(
      `${color} rg BT /${face} ${size} Tf ${x} ${y} Td (${words.replace(/[()\\]/g, '\\$&')}) Tj ET`,
    );
  };
  const rect = (x: number, y: number, w: number, h: number, color: string) =>
    list.push(`${color} rg ${x} ${y} ${w} ${h} re f`);
  const line = (x: number, y: number, xx: number, yy: number, size: number, color: string) =>
    list.push(`${color} RG ${size} w ${x} ${y} m ${xx} ${yy} l S`);
  const dot = (x: number, y: number, r: number, color: string) => {
    const q = 0.552285 * r;
    list.push(
      `${color} rg ${x - r} ${y} m ${x - r} ${y + q} ${x - q} ${y + r} ${x} ${y + r} c ${x + q} ${y + r} ${x + r} ${y + q} ${x + r} ${y} c ${x + r} ${y - q} ${x + q} ${y - r} ${x} ${y - r} c ${x - q} ${y - r} ${x - r} ${y - q} ${x - r} ${y} c f`,
    );
  };
  rect(0, 0, 612, 792, '1 1 1');
  rect(46, 729, 24, 25, ink);
  for (let i = 0; i < 3; i++) rect(51 + 5 * i, 735, 3, 7 + 3 * i, lime);
  text(81, 736, 13, 'CiteMotion   /   Teaching example', green, 'F2');
  text(438, 736, 10, 'SYNTHETIC DATA', green, 'F3');
  line(46, 709, 566, 709, 0.8, '.81 .86 .82');
  const header = [...list];
  const title = 'Predicting a turn on a toy street';
  text(46, 659, 30, title, ink, 'F2');
  text(
    46,
    632,
    12,
    'A fictional exercise for testing paper-to-video workflows. All numbers are invented.',
    muted,
  );
  text(46, 586, 17, 'Abstract', green, 'F2');
  text(46, 560, 12, 'A turn is difficult to predict when a walker has multiple plausible paths.');
  text(46, 540, 12, 'We observe 3.2 seconds of motion and predict the next 4.8 seconds.');
  text(46, 520, 12, 'On toy streets, mean error: Cedar 1.21 m; Spruce 0.94 m.');
  text(
    46,
    500,
    12,
    'These simulated streets cannot establish how either method works on real crossings.',
  );
  rect(46, 238, 520, 226, ink);
  for (let j = 0; j < 18; j++) line(59 + j * 29, 251, 59 + j * 29, 414, 0.3, '.17 .33 .28');
  for (let j = 0; j < 6; j++) line(59, 260 + j * 29, 553, 260 + j * 29, 0.3, '.17 .33 .28');
  text(66, 434, 12, 'Observed path', lime, 'F2');
  text(289, 434, 12, 'Possible continuations', '1 1 1', 'F2');
  line(255, 253, 255, 417, 0.65, '.58 .68 .60');
  const path = (x: number, y: number, dx: number, dy: number, n: number, color: string) => {
    for (let k = 0; k < n; k++) {
      const point = (u: number) => [x + dx * u, y + dy * u * u] as const;
      line(...point(k / n), ...point((k + 1) / n), 2, color);
      dot(...point((k + 1) / n), 3, color);
    }
  };
  path(61, 315, 194, 16, 8, lime);
  path(255, 331, 262, 76, 12, '1 1 1');
  path(255, 331, 262, 23, 12, '.42 .88 .79');
  path(255, 331, 262, -58, 12, '.99 .70 .43');
  dot(255, 331, 6, lime);
  text(67, 255, 10, 'HISTORY', lime, 'F3');
  text(276, 255, 10, 'FORECAST', '.87 .94 .89', 'F3');
  text(46, 214, 11, 'Figure 1. A synthetic crossing. No model was trained to make these paths.', muted);
  text(46, 164, 17, 'Scope', green, 'F2');
  text(
    46,
    139,
    12,
    'The toy example uses an illustrative comparison and contains no measured outcomes.',
  );
  line(46, 75, 566, 75, 0.8, '.81 .86 .82');
  text(46, 51, 10, 'CITEMOTION   /   ORIGINAL DEMO', muted, 'F3');
  text(529, 51, 10, '01/02', muted, 'F3');
  const pageOne = list.join('\n') + '\n';
  list.length = 0;
  list.push(...header);
  text(46, 659, 30, 'Where does the forecast start?', ink, 'F2');
  text(
    46,
    626,
    12,
    'The last observed position sets a boundary. Positions after it are unknown.',
    muted,
  );
  const sand = '.987 .939 .847',
    teal = '.023 .36 .30';
  rect(46, 380, 520, 217, sand);
  text(69, 557, 16, 'Observe', ink, 'F2');
  text(69, 532, 22, '3.2 s', green, 'F2');
  text(295, 557, 16, 'Predict', ink, 'F2');
  text(295, 532, 22, '4.8 s', teal, 'F2');
  for (let i = 0; i < 20; i++) {
    const color = i < 8 ? ink : '.88 .37 .18';
    const x = 72 + i * 23.5;
    rect(x, 460, 18, 31, color);
    line(x + 9, 451, x + 9, 442, 1, color);
  }
  line(257, 414, 257, 573, 1, muted);
  dot(257, 475, 4, green);
  text(73, 413, 10, 'HISTORY', green, 'F3');
  text(295, 413, 10, 'UNKNOWN FUTURE', green, 'F3');
  text(
    46,
    354,
    11,
    'Figure 2. Observe for 3.2 seconds, then predict 4.8 seconds on a synthetic street.',
    muted,
  );
  text(46, 291, 11, 'Table 1. Mean error on toy streets only. Cedar 1.21 m, Spruce 0.94 m.', muted);
  const accent = '.81 .92 .86';
  rect(46, 135, 520, 38, accent);
  for (const y of [250, 210, 135]) line(46, y, 566, y, 1.1, ink);
  for (const [i, values] of [
    ['Model', 'Mean error', 'Data'],
    ['Cedar', '1.21 m', 'Synthetic'],
    ['Spruce', '0.94 m', 'Synthetic'],
  ].entries()) {
    for (const [j, v] of values.entries())
      text([62, 232, 415][j], 224 - i * 38, 15, v, ink, i === 0 ? 'F2' : 'F1');
  }
  text(46, 104, 11, 'These invented values are for the example only.', muted);
  line(46, 75, 566, 75, 0.8, '.81 .86 .82');
  text(46, 51, 10, 'CITEMOTION   /   ORIGINAL DEMO', muted, 'F3');
  text(529, 51, 10, '02/02', muted, 'F3');
  const pageTwo = list.join('\n') + '\n';
  const page = (id: number) =>
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R /F2 5 0 R /F3 6 0 R >> >> /Contents ${id} 0 R >>`;
  const stream = (content: string) =>
    '<< /Length ' + content.length + ' >>\nstream\n' + content + 'endstream';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 9 0 R] /Count 2 >>',
    page(7),
    ...['Helvetica', 'Helvetica-Bold', 'Courier'].map(
      (f) => '<< /Type /Font /Subtype /Type1 /BaseFont /' + f + ' >>',
    ),
    stream(pageOne),
    '<< /Title (' + title + ') /Author (CiteMotion contributors) >>',
    page(10),
    stream(pageTwo),
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = ['0000000000 65535 f \n'];
  objects.forEach((obj, i) => {
    offsets.push(String(pdf.length).padStart(10, '0') + ' 00000 n \n');
    pdf += i + 1 + ' 0 obj\n' + obj + '\nendobj\n';
  });
  const start = pdf.length;
  pdf +=
    'xref\n0 ' +
    offsets.length +
    '\n' +
    offsets.join('') +
    'trailer\n<< /Root 1 0 R /Info 8 0 R /Size ' +
    offsets.length +
    ' >>\nstartxref\n' +
    start +
    '\n%%EOF\n';
  return new TextEncoder().encode(pdf);
}
