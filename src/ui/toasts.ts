import { iconSvg } from './icons';

export interface ToastOptions {
  message: string;
  subMessage?: string;
  kind?: 'info' | 'error' | 'undo';
  durationMs?: number;
  onUndo?: () => void;
}

export class ToastManager {
  private container: HTMLElement;
  private activeUndoEl: HTMLElement | null = null;

  constructor(container: HTMLElement) {
    this.container = container;
  }

  show(opts: ToastOptions): void {
    const kind = opts.kind ?? 'info';
    const durationMs = opts.durationMs ?? (kind === 'undo' ? 8000 : kind === 'error' ? 6500 : 4200);

    if (kind === 'undo' && this.activeUndoEl) {
      this.dismiss(this.activeUndoEl, true);
    }

    const toast = document.createElement('div');
    toast.className = `toast${kind === 'error' ? ' is-error' : ''}`;
    toast.setAttribute('role', kind === 'error' ? 'alert' : 'status');
    toast.style.setProperty('--toast-dur', `${durationMs}ms`);

    const body = document.createElement('div');
    body.className = 'toast-body';

    const title = document.createElement('span');
    title.textContent = opts.message;
    body.appendChild(title);

    if (opts.subMessage) {
      const sub = document.createElement('span');
      sub.className = 'toast-sub';
      sub.textContent = opts.subMessage;
      body.appendChild(sub);
    }

    const actions = document.createElement('div');
    actions.className = 'toast-actions';

    if (kind === 'undo' && opts.onUndo) {
      const undoBtn = document.createElement('button');
      undoBtn.type = 'button';
      undoBtn.className = 'toast-undo-btn';
      undoBtn.textContent = 'Undo';
      undoBtn.addEventListener('click', () => {
        opts.onUndo?.();
        this.dismiss(toast);
      });
      actions.appendChild(undoBtn);
    }

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'toast-close-btn';
    closeBtn.setAttribute('aria-label', 'Dismiss notification');
    closeBtn.innerHTML = iconSvg('close');
    closeBtn.addEventListener('click', () => this.dismiss(toast));
    actions.appendChild(closeBtn);

    toast.append(body, actions);

    if (kind === 'undo') {
      const progress = document.createElement('div');
      progress.className = 'toast-progress';
      toast.appendChild(progress);
      this.activeUndoEl = toast;
    }

    this.container.appendChild(toast);

    const timer = window.setTimeout(() => {
      this.dismiss(toast);
    }, durationMs);
    toast.dataset.timerId = String(timer);
  }

  private dismiss(toast: HTMLElement, immediate = false): void {
    if (!toast.isConnected) return;
    const timerId = Number(toast.dataset.timerId);
    if (timerId) window.clearTimeout(timerId);

    if (this.activeUndoEl === toast) {
      this.activeUndoEl = null;
    }

    if (immediate) {
      toast.remove();
      return;
    }

    toast.classList.add('is-leaving');
    window.setTimeout(() => toast.remove(), 190);
  }
}
