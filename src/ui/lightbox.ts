import { ThumbnailQueue } from '../core/thumbnailQueue';
import { ActivePageView, PageMode, SourceFile } from '../types';
import { iconSvg } from './icons';
import { prefersReducedMotion } from './motion';

export interface LightboxCallbacks {
  getActivePages: () => ActivePageView[];
  getFile: (fileId: string) => SourceFile | undefined;
  onSetMode: (pageId: string, mode: PageMode) => void;
  onRemovePage: (pageId: string) => void;
  getOriginCard: (pageId: string) => HTMLElement | null;
}

export class Lightbox {
  private root: HTMLElement;
  private counterEl: HTMLElement;
  private closeBtn: HTMLButtonElement;
  private prevBtn: HTMLButtonElement;
  private nextBtn: HTMLButtonElement;
  private stageEl: HTMLElement;
  private frameEl: HTMLElement;
  private pageWrapEl: HTMLElement;
  private imgEl: HTMLImageElement;
  private colourBtn: HTMLButtonElement;
  private bwBtn: HTMLButtonElement;
  private removeBtn: HTMLButtonElement;

  private thumbnails: ThumbnailQueue;
  private callbacks: LightboxCallbacks;

  private isOpenState = false;
  private currentPageId: string | null = null;
  private returnFocusEl: HTMLElement | null = null;
  private hiResUrl: string | null = null;
  private renderToken = 0;

  // Zoom & pan state
  private zoom = 1;
  private panX = 0;
  private panY = 0;
  private pointers = new Map<number, { x: number; y: number }>();
  private pinchStartDist = 0;
  private pinchStartZoom = 1;
  private dragStart: { x: number; y: number; panX: number; panY: number } | null = null;
  private swipeStart: { x: number; y: number; time: number } | null = null;
  private lastTapTime = 0;

  constructor(root: HTMLElement, thumbnails: ThumbnailQueue, callbacks: LightboxCallbacks) {
    this.root = root;
    this.thumbnails = thumbnails;
    this.callbacks = callbacks;

    this.root.className = 'lightbox';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-label', 'Page preview');
    this.root.hidden = true;

    this.root.innerHTML = `
      <div class="lightbox-top">
        <div class="lightbox-counter tabular" id="lb-counter"></div>
        <button type="button" class="lightbox-icon-btn" id="lb-close" aria-label="Close preview">
          ${iconSvg('close')}
        </button>
      </div>
      <div class="lightbox-stage" id="lb-stage">
        <button type="button" class="lightbox-icon-btn lightbox-nav lightbox-prev" id="lb-prev" aria-label="Previous page">
          ${iconSvg('chevron-left')}
        </button>
        <div class="lightbox-card-frame" id="lb-frame">
          <div class="lightbox-page-wrap is-colour" id="lb-page-wrap">
            <img class="lightbox-img" id="lb-img" alt="Page preview" draggable="false" />
          </div>
        </div>
        <button type="button" class="lightbox-icon-btn lightbox-nav lightbox-next" id="lb-next" aria-label="Next page">
          ${iconSvg('chevron-right')}
        </button>
      </div>
      <div class="lightbox-bottom">
        <div class="lightbox-bottom-bar">
          <div class="segmented" role="group" aria-label="Print mode for this page">
            <button type="button" class="seg-btn" id="lb-colour" aria-pressed="true">
              <span class="dot dot-colour" aria-hidden="true"></span>
              <span>Colour</span>
            </button>
            <button type="button" class="seg-btn" id="lb-bw" aria-pressed="false">
              <span class="dot dot-bw" aria-hidden="true"></span>
              <span>B&amp;W</span>
            </button>
          </div>
          <button type="button" class="btn lightbox-remove-btn" id="lb-remove">
            ${iconSvg('trash')}
            <span>Remove page</span>
          </button>
        </div>
      </div>
    `;

    this.counterEl = this.root.querySelector('#lb-counter')!;
    this.closeBtn = this.root.querySelector('#lb-close')!;
    this.prevBtn = this.root.querySelector('#lb-prev')!;
    this.nextBtn = this.root.querySelector('#lb-next')!;
    this.stageEl = this.root.querySelector('#lb-stage')!;
    this.frameEl = this.root.querySelector('#lb-frame')!;
    this.pageWrapEl = this.root.querySelector('#lb-page-wrap')!;
    this.imgEl = this.root.querySelector('#lb-img')!;
    this.colourBtn = this.root.querySelector('#lb-colour')!;
    this.bwBtn = this.root.querySelector('#lb-bw')!;
    this.removeBtn = this.root.querySelector('#lb-remove')!;

    this.bindEvents();
  }

  isOpen(): boolean {
    return this.isOpenState;
  }

  open(pageId: string, triggerEl?: HTMLElement | null): void {
    const active = this.callbacks.getActivePages();
    const index = active.findIndex((v) => v.page.id === pageId);
    if (index === -1) return;

    this.returnFocusEl = triggerEl ?? (document.activeElement as HTMLElement | null);
    this.currentPageId = pageId;
    this.isOpenState = true;
    this.resetZoom(false);

    this.root.hidden = false;
    this.syncCurrentPage();

    // FLIP shared-element entry from originating card rect
    const originCard = this.callbacks.getOriginCard(pageId);
    const originRect = originCard?.getBoundingClientRect();

    requestAnimationFrame(() => {
      this.root.classList.add('is-open');
      if (originRect && !prefersReducedMotion()) {
        const targetRect = this.frameEl.getBoundingClientRect();
        if (targetRect.width > 0 && targetRect.height > 0) {
          const dx = originRect.left + originRect.width / 2 - (targetRect.left + targetRect.width / 2);
          const dy = originRect.top + originRect.height / 2 - (targetRect.top + targetRect.height / 2);
          const scale = Math.min(
            originRect.width / targetRect.width,
            originRect.height / targetRect.height
          );
          this.frameEl.style.transition = 'none';
          this.frameEl.style.transform = `translate(${dx}px, ${dy}px) scale(${scale})`;
          void this.frameEl.offsetWidth;
          this.frameEl.style.transition = 'transform 300ms var(--ease-out)';
          this.frameEl.style.transform = 'translate(0px, 0px) scale(1)';
          window.setTimeout(() => {
            if (this.isOpenState) this.frameEl.style.transition = '';
          }, 310);
        }
      }
      this.closeBtn.focus();
    });
  }

  close(): void {
    if (!this.isOpenState) return;
    this.isOpenState = false;
    const pageId = this.currentPageId;
    const originCard = pageId ? this.callbacks.getOriginCard(pageId) : null;
    const originRect = originCard?.getBoundingClientRect();

    this.resetZoom(false);
    this.root.classList.remove('is-open');

    if (originRect && !prefersReducedMotion()) {
      const targetRect = this.frameEl.getBoundingClientRect();
      if (targetRect.width > 0 && targetRect.height > 0) {
        const dx = originRect.left + originRect.width / 2 - (targetRect.left + targetRect.width / 2);
        const dy = originRect.top + originRect.height / 2 - (targetRect.top + targetRect.height / 2);
        const scale = Math.min(
          originRect.width / targetRect.width,
          originRect.height / targetRect.height
        );
        this.frameEl.style.transition = 'transform 260ms var(--ease-out)';
        this.frameEl.style.transform = `translate(${dx}px, ${dy}px) scale(${scale})`;
      }
    }

    const delay = prefersReducedMotion() ? 90 : 270;
    window.setTimeout(() => {
      if (this.isOpenState) return;
      this.root.hidden = true;
      this.frameEl.style.transition = '';
      this.frameEl.style.transform = '';
      this.revokeHiRes();
      const targetFocus =
        (pageId ? this.callbacks.getOriginCard(pageId) : null) ?? this.returnFocusEl;
      if (targetFocus && targetFocus.isConnected) {
        targetFocus.focus();
      }
      this.currentPageId = null;
    }, delay);
  }

  syncAfterStateChange(): void {
    if (!this.isOpenState) return;
    const active = this.callbacks.getActivePages();
    if (active.length === 0) {
      this.close();
      return;
    }
    if (!this.currentPageId || !active.some((v) => v.page.id === this.currentPageId)) {
      this.currentPageId = active[0].page.id;
      this.resetZoom(false);
    }
    this.syncCurrentPage();
  }

  private syncCurrentPage(): void {
    const active = this.callbacks.getActivePages();
    const index = active.findIndex((v) => v.page.id === this.currentPageId);
    if (index === -1) return;

    const view = active[index];
    const { page } = view;
    this.counterEl.textContent = `${index + 1} / ${active.length}`;
    this.prevBtn.disabled = index === 0;
    this.nextBtn.disabled = index === active.length - 1;

    const isBw = page.mode === 'bw';
    this.pageWrapEl.classList.toggle('is-bw', isBw);
    this.pageWrapEl.classList.toggle('is-colour', !isBw);
    this.imgEl.classList.toggle('is-bw', isBw);
    this.colourBtn.setAttribute('aria-pressed', String(!isBw));
    this.bwBtn.setAttribute('aria-pressed', String(isBw));

    const cachedThumb = this.thumbnails.getCachedUrl(page.id);
    if (cachedThumb) {
      this.imgEl.src = cachedThumb;
    }

    const file = this.callbacks.getFile(page.fileId);
    if (!file) return;

    const token = ++this.renderToken;
    this.revokeHiRes();
    void this.thumbnails
      .renderHighResUrl(page, file, 1800)
      .then((url) => {
        if (!url) return;
        if (!this.isOpenState || token !== this.renderToken || this.currentPageId !== page.id) {
          URL.revokeObjectURL(url);
          return;
        }
        this.hiResUrl = url;
        this.imgEl.src = url;
      })
      .catch((err) => {
        console.error('Lightbox preview render failed:', err);
      });
  }

  private revokeHiRes(): void {
    if (this.hiResUrl) {
      URL.revokeObjectURL(this.hiResUrl);
      this.hiResUrl = null;
    }
  }

  private stepPage(delta: number): void {
    const active = this.callbacks.getActivePages();
    const index = active.findIndex((v) => v.page.id === this.currentPageId);
    if (index === -1) return;
    const nextIndex = index + delta;
    if (nextIndex < 0 || nextIndex >= active.length) return;
    this.currentPageId = active[nextIndex].page.id;
    this.resetZoom(false);
    this.syncCurrentPage();
  }

  private applyZoomTransform(animate = false): void {
    this.frameEl.style.transition = animate && !prefersReducedMotion() ? 'transform 180ms var(--ease-out)' : 'none';
    this.frameEl.style.transform = `translate(${this.panX}px, ${this.panY}px) scale(${this.zoom})`;
    this.stageEl.style.cursor = this.zoom > 1 ? 'grab' : 'default';
  }

  private resetZoom(animate = true): void {
    this.zoom = 1;
    this.panX = 0;
    this.panY = 0;
    this.applyZoomTransform(animate);
  }

  private clampPan(): void {
    if (this.zoom <= 1) {
      this.panX = 0;
      this.panY = 0;
      return;
    }
    const maxPanX = ((this.zoom - 1) * this.imgEl.clientWidth) / 2 + 40;
    const maxPanY = ((this.zoom - 1) * this.imgEl.clientHeight) / 2 + 40;
    this.panX = Math.max(-maxPanX, Math.min(maxPanX, this.panX));
    this.panY = Math.max(-maxPanY, Math.min(maxPanY, this.panY));
  }

  private bindEvents(): void {
    this.closeBtn.addEventListener('click', () => this.close());
    this.prevBtn.addEventListener('click', () => this.stepPage(-1));
    this.nextBtn.addEventListener('click', () => this.stepPage(1));

    this.colourBtn.addEventListener('click', () => {
      if (!this.currentPageId) return;
      this.callbacks.onSetMode(this.currentPageId, 'colour');
      this.syncCurrentPage();
    });

    this.bwBtn.addEventListener('click', () => {
      if (!this.currentPageId) return;
      this.callbacks.onSetMode(this.currentPageId, 'bw');
      this.syncCurrentPage();
    });

    this.removeBtn.addEventListener('click', () => {
      if (!this.currentPageId) return;
      const active = this.callbacks.getActivePages();
      const idx = active.findIndex((v) => v.page.id === this.currentPageId);
      const nextFallback = active[idx + 1]?.page.id ?? active[idx - 1]?.page.id ?? null;
      const removingId = this.currentPageId;
      this.currentPageId = nextFallback;
      this.callbacks.onRemovePage(removingId);
      if (!nextFallback) {
        this.close();
      } else {
        this.resetZoom(false);
        this.syncCurrentPage();
      }
    });

    // Click backdrop scrim closes preview
    this.stageEl.addEventListener('click', (e) => {
      if (e.target === this.stageEl && this.zoom === 1) {
        this.close();
      }
    });

    // Double-click toggles fit / 200% zoom
    this.frameEl.addEventListener('dblclick', (e) => {
      e.preventDefault();
      if (this.zoom > 1.05) {
        this.resetZoom(true);
      } else {
        this.zoom = 2;
        this.panX = 0;
        this.panY = 0;
        this.applyZoomTransform(true);
      }
    });

    // Wheel zoom up to 300%
    this.stageEl.addEventListener(
      'wheel',
      (e) => {
        if (!this.isOpenState) return;
        e.preventDefault();
        const delta = -e.deltaY * 0.0022;
        const nextZoom = Math.max(1, Math.min(3, this.zoom * (1 + delta)));
        this.zoom = nextZoom;
        this.clampPan();
        this.applyZoomTransform(false);
      },
      { passive: false }
    );

    // Pointer events for pan, pinch zoom, double-tap, and touch swipe
    this.stageEl.addEventListener('pointerdown', (e) => {
      if ((e.target as HTMLElement).closest('button')) return;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.stageEl.setPointerCapture(e.pointerId);

      if (this.pointers.size === 2) {
        const pts = [...this.pointers.values()];
        this.pinchStartDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        this.pinchStartZoom = this.zoom;
        this.dragStart = null;
        this.swipeStart = null;
      } else if (this.pointers.size === 1) {
        if (e.pointerType === 'touch') {
          const now = Date.now();
          if (now - this.lastTapTime < 280) {
            this.lastTapTime = 0;
            if (this.zoom > 1.05) this.resetZoom(true);
            else {
              this.zoom = 2;
              this.applyZoomTransform(true);
            }
            return;
          }
          this.lastTapTime = now;
        }
        if (this.zoom > 1) {
          this.dragStart = { x: e.clientX, y: e.clientY, panX: this.panX, panY: this.panY };
          this.stageEl.style.cursor = 'grabbing';
        } else if (e.pointerType === 'touch') {
          this.swipeStart = { x: e.clientX, y: e.clientY, time: Date.now() };
        }
      }
    });

    this.stageEl.addEventListener('pointermove', (e) => {
      if (!this.pointers.has(e.pointerId)) return;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (this.pointers.size === 2 && this.pinchStartDist > 0) {
        const pts = [...this.pointers.values()];
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        this.zoom = Math.max(1, Math.min(3, this.pinchStartZoom * (dist / this.pinchStartDist)));
        this.clampPan();
        this.applyZoomTransform(false);
      } else if (this.pointers.size === 1 && this.dragStart && this.zoom > 1) {
        this.panX = this.dragStart.panX + (e.clientX - this.dragStart.x);
        this.panY = this.dragStart.panY + (e.clientY - this.dragStart.y);
        this.clampPan();
        this.applyZoomTransform(false);
      }
    });

    const onPointerEnd = (e: PointerEvent) => {
      if (this.swipeStart && this.pointers.size === 1 && this.zoom === 1) {
        const dx = e.clientX - this.swipeStart.x;
        const dy = e.clientY - this.swipeStart.y;
        const dt = Date.now() - this.swipeStart.time;
        if (dt < 450 && Math.abs(dx) > 54 && Math.abs(dx) > Math.abs(dy) * 1.4) {
          this.stepPage(dx < 0 ? 1 : -1);
        }
      }
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this.pinchStartDist = 0;
      if (this.pointers.size === 0) {
        this.dragStart = null;
        this.swipeStart = null;
        this.stageEl.style.cursor = this.zoom > 1 ? 'grab' : 'default';
      }
    };

    this.stageEl.addEventListener('pointerup', onPointerEnd);
    this.stageEl.addEventListener('pointercancel', onPointerEnd);

    // Keyboard & focus trap inside modal
    this.root.addEventListener('keydown', (e) => {
      if (!this.isOpenState) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        this.close();
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        this.stepPage(-1);
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        this.stepPage(1);
        return;
      }
      if (e.key === 'c' || e.key === 'C') {
        if (this.currentPageId) {
          this.callbacks.onSetMode(this.currentPageId, 'colour');
          this.syncCurrentPage();
        }
        return;
      }
      if (e.key === 'b' || e.key === 'B') {
        if (this.currentPageId) {
          this.callbacks.onSetMode(this.currentPageId, 'bw');
          this.syncCurrentPage();
        }
        return;
      }
      if (e.key === 'Tab') {
        const focusables = [
          ...this.root.querySelectorAll<HTMLElement>(
            'button:not(:disabled), [tabindex]:not([tabindex="-1"])'
          ),
        ];
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    });
  }
}
