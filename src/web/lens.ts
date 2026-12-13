import { sourceRect, type PageImage } from '../core/figures.ts';
import type { Lens, Region } from '../core/story.ts';
import { clamp } from '../core/time.ts';
import { detailArea } from '../renderer/figure.ts';
import { el, tr } from './ui.ts';

/** Share the same crop-relative controls in the editor and in the offline reader. */
export function lensControl(
  host: HTMLElement,
  page: PageImage,
  region: Region,
  initial: Lens,
  update: (lens: Lens) => void,
) {
  const crop = sourceRect(page, region);
  const view = document.createElement('div');
  view.className = 'lens-control';
  view.innerHTML = `<canvas class="lens-map" tabindex="0" role="group" aria-label="${tr('Choose the detail with the arrow keys or a pointer', '用方向键或点按选择放大的位置')}"></canvas>
    <label class="range"><span>${tr('Magnification', '放大倍数')} <output></output></span><input type="range" data-magnify min="10" max="40" step="1"></label>`;
  host.append(view);
  const map = el<HTMLCanvasElement>('canvas', view);
  const slider = el<HTMLInputElement>('input', view);
  const ratio = Math.min(1, 980 / crop.w, 560 / crop.h);
  map.width = Math.max(1, Math.round(crop.w * ratio));
  map.height = Math.max(1, Math.round(crop.h * ratio));
  const ctx = map.getContext('2d')!;
  const lens = { ...initial };
  const draw = () => {
    const { width: w, height: h } = map;
    ctx.drawImage(page.image, crop.x, crop.y, crop.w, crop.h, 0, 0, w, h);
    const area = detailArea(w, h, lens);
    const x = w * area.x,
      y = h * area.y,
      cw = w * area.w,
      ch = h * area.h;
    if (lens.zoom > 1) {
      ctx.beginPath();
      ctx.rect(0, 0, w, h);
      ctx.rect(x, y, cw, ch);
      ctx.fillStyle = 'rgba(7,27,26,0.57)';
      ctx.fill('evenodd');
      const stroke = Math.min(6, Math.max(1, Math.max(w, h) / 146));
      ctx.lineWidth = stroke * 1.6;
      ctx.strokeStyle = '#083023';
      ctx.strokeRect(x, y, cw, ch);
      ctx.lineWidth = stroke;
      ctx.strokeStyle = '#c6ff63';
      ctx.strokeRect(x, y, cw, ch);
    }
    el('output', view).textContent = lens.zoom.toFixed(1) + '×';
    slider.value = String(Math.round(lens.zoom * 10));
    slider.setAttribute('aria-valuetext', lens.zoom.toFixed(1) + '×');
  };
  const move = (x: number, y: number) => {
    lens.x = clamp(x);
    lens.y = clamp(y);
    if (lens.zoom <= 1) lens.zoom = 2;
    slider.value = String(Math.round(lens.zoom * 10));
    // The mobile view mirrors the main canvas on input.
    slider.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const pick = (ev: PointerEvent) => {
    const r = map.getBoundingClientRect();
    move((ev.clientX - r.x) / r.width, (ev.clientY - r.y) / r.height);
  };
  map.onpointerdown = (ev) => {
    if (ev.button !== 0) return;
    map.setPointerCapture(ev.pointerId);
    pick(ev);
  };
  map.onpointermove = (ev) => {
    if (map.hasPointerCapture(ev.pointerId)) pick(ev);
  };
  map.onkeydown = (ev) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(ev.key)) return;
    ev.preventDefault();
    ev.stopPropagation();
    const d = ev.shiftKey ? 0.15 : 0.05;
    move(
      lens.x + (ev.key === 'ArrowLeft' ? -d : ev.key === 'ArrowRight' ? d : 0),
      lens.y + (ev.key === 'ArrowUp' ? -d : ev.key === 'ArrowDown' ? d : 0),
    );
  };
  slider.oninput = () => {
    lens.zoom = Number(slider.value) / 10;
    draw();
    update({ ...lens });
  };
  draw();
}
