import { figureImage, type PageImage, type Frames } from '../core/figures.ts';
import { drawFigure } from './figure.ts';
import { type Story, type Scene, type Evidence, type Lens, evidenceOf } from '../core/story.ts';
import { at, caption, clamp, easeOut } from '../core/time.ts';
import { Paint, type Ctx } from './paint.ts';
import { routes, type RouteInput } from './routes.ts';
import { bars, timeline, windows, flow, passage, metric } from './diagrams.ts';
import { obstaclePlot, tradeoffPlot, scoresPlot, mechanismPlot } from './models.ts';
import { noise } from './noise.ts';
import { matched, changePlot, boundRange, combinePlot, freezePlot, graphPlot } from './patterns.ts';

export type Interaction = {
  lens?: Lens;
  bend?: number;
  balance?: number;
  route?: RouteInput;
  noise?: number;
  stride?: number;
  pad?: boolean;
  time?: number;
};
export type Layout = 'portrait' | 'landscape';
export type FrameOptions = {
  layout?: Layout;
  ambient?: number;
  ai?: boolean;
  frames?: Frames;
  interactive?: Interaction;
};

export function labelForArt(art: Scene['art'], lang: Story['lang']) {
  const zh = lang === 'zh';
  switch (art.kind) {
    case 'obstacles':
    case 'tradeoff':
    case 'mechanism':
    case 'timeline':
    case 'routes':
    case 'noise':
    case 'graph':
    case 'freeze':
    case 'combine':
    case 'flow':
      return zh ? '教学示意' : 'Illustration';
    case 'windows':
      return zh ? '按公式计算' : 'Calculated';
    case 'scores':
    case 'metric':
    case 'compare':
    case 'horizons':
    case 'change':
    case 'paired':
    case 'ablation':
    case 'range':
      return zh ? '数据读图' : 'Reported figures';
    case 'figure':
      return zh ? '原文局部' : 'PDF region';
    case 'passage':
      return zh ? '文字依据' : 'Source';
  }
}
function diagram(
  d: Paint,
  s: Scene,
  e: Evidence,
  p: number,
  t: number,
  control?: Interaction,
  page?: PageImage,
) {
  const art = s.art;
  switch (art.kind) {
    case 'figure':
      drawFigure(d, e, art, p, page, control?.lens);
      break;
    case 'obstacles':
      obstaclePlot(d, p, t, control?.bend);
      break;
    case 'tradeoff':
      tradeoffPlot(d, e, p, t, control?.balance);
      break;
    case 'scores':
      scoresPlot(d, e, p);
      break;
    case 'mechanism':
      mechanismPlot(d, e, p);
      break;
    case 'routes':
      routes(d, art, p, t, control?.route);
      break;
    case 'windows':
      windows(
        d,
        {
          ...art,
          stride: clamp(control?.stride ?? art.stride, 1, art.size),
          pad: control?.pad ?? art.pad,
        },
        p,
        t,
      );
      break;
    case 'noise':
      noise(d, art, p, control?.noise);
      break;
    case 'compare':
      bars(d, 'compare', e, art, p);
      break;
    case 'horizons':
      bars(d, 'horizons', e, undefined, p);
      break;
    case 'timeline':
      timeline(d, art, p, control?.time);
      break;
    case 'metric':
      metric(d, art, e, p, t);
      break;
    case 'flow':
      flow(d, art, p, t);
      break;
    case 'change':
      changePlot(d, e, p);
      break;
    case 'ablation':
    case 'paired':
      matched(d, e, p, art.kind);
      break;
    case 'range':
      boundRange(d, e, p);
      break;
    case 'combine':
      combinePlot(d, e, p, t);
      break;
    case 'graph':
      graphPlot(d, p, t, e);
      break;
    case 'freeze':
      freezePlot(d, p, t);
      break;
    case 'passage':
      passage(d, e, art, p);
      break;
    default: {
      const exhaustive: never = art;
      throw new Error('Unknown visual ' + String(exhaustive));
    }
  }
}
function mark(d: Paint, story: Story, index: number, right: number) {
  const { ink, a, b } = d.theme;
  d.move(56, 62, () => {
    for (let i = 0; i < 3; i++) d.box(i * 11, -2 - i * 6, 7, 18 + i * 6, i === 1 ? b : a, 4);
  });
  d.text(story.shortName, 104, 80, 30, ink, 'left', 760, right - 290);
  d.text(
    String(index + 1).padStart(2, '0') + ' / ' + String(story.scenes.length).padStart(2, '0'),
    right,
    79,
    23,
    a,
    'right',
    500,
    153,
    1,
    'mono',
  );
}
function heading(d: Paint, s: Scene, p: number, land: boolean) {
  const { a, ink } = d.theme;
  const { lines, size } = d.fit(
    s.title,
    land ? 495 : 620,
    d.zh ? 67 : 62,
    land ? 36 : 34,
    land ? 4 : 3,
    800,
  );
  const height = size * 1.13;
  const y = (land ? 277 : 196) - (lines.length - 1) * height * 0.5 + size * 0.34;
  lines.forEach((line, i) =>
    d.text(
      line,
      land ? 56 : 51,
      y + i * height + 8 * (1 - easeOut(p * 9)),
      size,
      i === 0 ? ink : a,
      'left',
      800,
      land ? 495 : 620,
    ),
  );
}
function subtitles(d: Paint, s: Scene, p: number, land: boolean) {
  const { ink } = d.theme;
  const { size, lines } = d.fit(caption(s, p), land ? 483 : 610, land ? 30 : 36, 23, land ? 5 : 4, 640);
  const step = size * 1.32;
  const first = (land ? 497 : 1055) - ((lines.length - 1) * step) / 2 + size * 0.32;
  lines.forEach((line, i) =>
    d.text(
      line,
      land ? 56 : 360,
      first + i * step,
      size,
      ink,
      land ? 'left' : 'center',
      640,
      land ? 483 : 615,
    ),
  );
}
export function paintFrame(
  ctx: Ctx,
  story: Story,
  time: number,
  { layout = 'portrait', interactive, ambient, frames, ai }: FrameOptions = {},
) {
  const d = new Paint(ctx, story);
  const { scene, index, p, local } = at(story, time);
  const e = evidenceOf(story, scene);
  const show = () =>
    diagram(
      d,
      scene,
      e,
      ambient === undefined
        ? p
        : scene.art.kind === 'noise'
          ? 0.08
          : scene.art.kind === 'obstacles'
            ? 0.3
            : 0.74,
      ambient ?? local,
      interactive,
      figureImage(story, scene, frames),
    );
  const land = layout === 'landscape',
    width = land ? 1280 : 720,
    height = land ? 720 : 1280;
  const { base, mid, b, ink, soft } = d.theme;
  ctx.save();
  try {
    ctx.setTransform(ctx.canvas.width / width, 0, 0, ctx.canvas.height / height, 0, 0);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = 1;
    d.box(0, 0, width, height, d.gradient(0, 0, width * 0.45, height, base, mid, base));
    d.halo(land ? 968 : 532, land ? 320 : 446, 544, b, 0.085);
    mark(d, story, index, land ? 552 : 665);
    heading(d, scene, p, land);
    const captionKind = interactive?.lens
      ? d.tr('Magnified detail', '原图细节')
      : interactive
        ? d.tr('Sandbox', '调整示意')
        : labelForArt(scene.art, story.lang);
    const footer =
      (e.kind === 'note' ? d.tr('Reading note', '读文笔记') : d.tr('Excerpt', '原文选段')) +
      '   ·   ' +
      e.label;
    if (land) {
      d.clip(575, 39, 669, 592, 25, () => {
        d.box(575, 39, 669, 592, base, 24, 0.35);
        d.move(575, 62 - 293 * 0.924, show, 0, 0.924);
      });
      d.text(
        captionKind + (ai ? d.tr('   /   AI voice', '   /   AI 配音') : ''),
        903,
        671,
        20,
        soft,
        'center',
        650,
        559,
      );
      d.line(55, 610, 527, 610, ink, 1.5, 0.2);
      d.text(footer, 55, 658, 21, soft, 'left', 560, 462);
    } else {
      d.clip(0, 296, 720, 622, 0, show);
      d.text(captionKind + '   /   ' + e.label, 360, 955, 22, soft, 'center', 620, 615);
      d.line(52, 1165, 668, 1165, ink, 1.4, 0.22);
      d.text(
        'CiteMotion' + (ai ? d.tr(' · AI voice', ' · AI 配音') : ''),
        53,
        1205,
        23,
        ink,
        'left',
        750,
        238,
        0.85,
      );
      d.text(
        story.paper.arxiv ? 'arXiv  ' + story.paper.arxiv : footer,
        666,
        1204,
        20,
        soft,
        'right',
        530,
        ai ? 353 : 417,
      );
    }
    subtitles(d, scene, p, land);
    if (index > 0 && local < 0.135)
      d.box(0, 0, width, height, base, 0, 0.63 * (1 - easeOut(local / 0.135)));
  } finally {
    ctx.restore();
  }
}
