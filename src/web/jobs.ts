import { modal, el, on, tr, esc, message, icon } from './ui.ts';

export type Progress = (value: string, percent?: number) => void;
export class Jobs {
  private active?: AbortController;
  private closed = false;
  cancel() {
    this.closed = true;
    this.active?.abort();
  }
  async run<T>(
    title: string,
    work: (signal: AbortSignal, report: Progress) => Promise<T>,
    done: (data: T) => void,
  ) {
    if (this.active || this.closed) return;
    const controller = (this.active = new AbortController()),
      signal = controller.signal;
    const d = modal(
      title,
      `<div class="working"><progress max="100"></progress><p role="status">${tr('Preparing…', '准备中…')}</p></div><div class="modal-actions"><button class="bordered" data-cancel>${tr('Cancel', '取消')}</button></div>`,
    );
    const stop = () => {
      controller.abort();
      if (d.open) d.close();
    };
    d.oncancel = stop;
    on(d, '[data-cancel],[data-action=close-modal]', stop);
    const report: Progress = (value, n) => {
      if (signal.aborted || this.closed) return;
      el('[role=status]', d).textContent = value;
      if (n != null) el<HTMLProgressElement>('progress', d).value = n;
    };
    try {
      const result = await work(signal, report);
      if (!signal.aborted && !this.closed) {
        d.oncancel = null;
        d.close();
        done(result);
      }
    } catch (error) {
      if (!signal.aborted && !this.closed) {
        d.oncancel = null;
        modal(
          tr('Could not finish', '未能完成操作'),
          `<p class="danger">${esc(message(error))}</p><p class="hint">${tr('The current project is still available.', '当前项目已保留。')}</p>`,
        );
      }
    } finally {
      if (this.active === controller) this.active = undefined;
      if (d.oncancel === stop) d.oncancel = null;
    }
  }
}
export function failure(err: unknown) {
  modal(
    tr('Check this step', '请检查这一步'),
    `<p class="danger">${icon('info', 17)} ${esc(message(err))}</p>`,
  );
}
