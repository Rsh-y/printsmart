import { ThumbnailQueue } from '../core/thumbnailQueue';
import { ActivePageView, AppState, SourceFile } from '../types';
import { iconSvg } from './icons';
import { captureCardRects, playFlipReflow, prefersReducedMotion } from './motion';

export interface PageGridCallbacks {
  getFilesMap: () => Map<string, SourceFile>;
  getActivePages: () => ActivePageView[];
  onToggleSelect: (pageId: string, opts?: { shift?: boolean; touchLongPress?: boolean }) => void;
  onSetSelection: (ids: Set<string>, anchorId?: string | null) => void;
  onSelectAll: () => void;
  onClearSelection: () => void;
  onTogglePageMode: (pageId: string) => void;
  onSetSelectedMode: (mode: 'colour' | 'bw') => void;
  onRemoveSelected: () => void;
  onOpenPreview: (pageId: string, triggerEl?: HTMLElement | null) => void;
  onReorderPages: (orderedIds: string[]) => void;
}

interface CardRefs {
  cardEl: HTMLElement;
  thumbBox: HTMLElement;
  imgEl: HTMLImageElement;
  checkBtn: HTMLButtonElement;
  expandBtn: HTMLButtonElement;
  numPill: HTMLElement;
  statePill: HTMLButtonElement;
  stateLabel: HTMLElement;
}

export class PageGrid {
  private gridEl: HTMLElement;
  private marqueeEl: HTMLElement;
  private thumbnails: ThumbnailQueue;
  private callbacks: PageGridCallbacks;

  private cardsById = new Map<string, CardRefs>();
  private lastOrderIds: string[] = [];

  // Marquee drag state (desktop mouse)
  private marqueeDrag: {
    startX: number;
    startY: number;
    curX: number;
    curY: number;
    active: boolean;
    baseSelected: Set<string>;
    additive: boolean;
    rafScroll: number | null;
  } | null = null;

  private suppressNextClick = false;
  private longPressTimer: number | null = null;
  private touchReorderId: number | null = null;
  private reorderDrag: {
    pageId: string; pointerId: number; startX: number; startY: number; moved: boolean;
    placeholder: HTMLElement | null; grabX: number; grabY: number;
  } | null = null;

  constructor(
    gridEl: HTMLElement,
    marqueeEl: HTMLElement,
    thumbnails: ThumbnailQueue,
    callbacks: PageGridCallbacks
  ) {
    this.gridEl = gridEl;
    this.marqueeEl = marqueeEl;
    this.thumbnails = thumbnails;
    this.callbacks = callbacks;

    this.gridEl.setAttribute('role', 'grid');
    this.gridEl.setAttribute('aria-label', 'Document pages');

    this.bindGridEvents();
  }

  getCardElement(pageId: string): HTMLElement | null {
    return this.cardsById.get(pageId)?.cardEl ?? null;
  }

  pulsePages(pageIds: string[]): void {
    if (prefersReducedMotion()) return;
    const maxAnimated = Math.min(pageIds.length, 20);
    for (let i = 0; i < maxAnimated; i += 1) {
      const refs = this.cardsById.get(pageIds[i]);
      if (!refs) continue;
      refs.cardEl.style.setProperty('--pulse-delay', `${i * 15}ms`);
      refs.cardEl.classList.remove('is-pulse');
      void refs.cardEl.offsetWidth;
      refs.cardEl.classList.add('is-pulse');
      window.setTimeout(() => {
        refs.cardEl.classList.remove('is-pulse');
        refs.cardEl.style.removeProperty('--pulse-delay');
      }, 520 + i * 15);
    }
  }

  update(state: AppState): void {
    const activeViews = this.callbacks.getActivePages();
    const filesMap = this.callbacks.getFilesMap();
    const nextOrderIds = activeViews.map((v) => v.page.id);
    const nextIdSet = new Set(nextOrderIds);

    const orderChanged =
      nextOrderIds.length !== this.lastOrderIds.length ||
      nextOrderIds.some((id, idx) => id !== this.lastOrderIds[idx]);

    const beforeRects = orderChanged ? captureCardRects(this.gridEl) : new Map<string, DOMRect>();

    // Remove deleted/soft-removed cards cleanly
    for (const [pageId, refs] of [...this.cardsById.entries()]) {
      if (!nextIdSet.has(pageId)) {
        this.thumbnails.unregisterCard(pageId);
        refs.cardEl.remove();
        this.cardsById.delete(pageId);
      }
    }

    this.gridEl.classList.toggle('has-selection', state.selectedIds.size > 0);

    // Reconcile cards in exact order
    activeViews.forEach((view, idx) => {
      const { page, activeNumber } = view;
      const file = filesMap.get(page.fileId);
      if (!file) return;

      let refs = this.cardsById.get(page.id);
      if (!refs) {
        refs = this.createCard(page.id, page.widthPt, page.heightPt, idx);
        this.cardsById.set(page.id, refs);
        this.thumbnails.registerCard(page, file, refs.cardEl, refs.imgEl);
      } else {
        // Re-sync page object on file/thumbnail slot if needed
        this.thumbnails.registerCard(page, file, refs.cardEl, refs.imgEl);
      }

      const isSelected = state.selectedIds.has(page.id);
      const isBw = page.mode === 'bw';

      refs.cardEl.classList.toggle('is-selected', isSelected);
      refs.cardEl.classList.toggle('is-bw', isBw);
      refs.cardEl.setAttribute('aria-selected', String(isSelected));
      refs.cardEl.setAttribute(
        'aria-label',
        `Page ${activeNumber}, ${isBw ? 'Black and white' : 'Colour'}${isSelected ? ', selected' : ''}`
      );

      refs.checkBtn.setAttribute('aria-pressed', String(isSelected));
      refs.numPill.textContent = String(activeNumber);

      refs.statePill.dataset.state = page.mode;
      refs.statePill.setAttribute(
        'aria-label',
        `Page ${activeNumber} mode: ${isBw ? 'Black and white' : 'Colour'}. Activate to switch.`
      );
      refs.stateLabel.textContent = isBw ? 'B&W' : 'Colour';

      const expectedAtIdx = this.gridEl.children[idx] ?? null;
      if (expectedAtIdx !== refs.cardEl) {
        this.gridEl.insertBefore(refs.cardEl, expectedAtIdx);
      }
    });

    if (orderChanged) {
      playFlipReflow(this.gridEl, beforeRects);
    }

    this.lastOrderIds = nextOrderIds;
  }

  private createCard(pageId: string, widthPt: number, heightPt: number, index: number): CardRefs {
    const cardEl = document.createElement('div');
    cardEl.className = 'page-card';
    cardEl.dataset.pageId = pageId;
    cardEl.tabIndex = 0;
    cardEl.setAttribute('role', 'gridcell');
    cardEl.style.setProperty('--stagger', String(Math.min(index, 40)));

    const thumbBox = document.createElement('div');
    thumbBox.className = 'page-thumb-box';
    const safeRatio = Math.max(0.4, Math.min(2.4, widthPt / Math.max(1, heightPt)));
    thumbBox.style.aspectRatio = String(safeRatio);

    const skeleton = document.createElement('div');
    skeleton.className = 'page-skeleton';
    skeleton.setAttribute('aria-hidden', 'true');

    const imgEl = document.createElement('img');
    imgEl.className = 'page-thumb-img';
    imgEl.alt = '';
    imgEl.decoding = 'async';

    const topOverlay = document.createElement('div');
    topOverlay.className = 'page-card-overlay-top';

    const checkBtn = document.createElement('button');
    checkBtn.type = 'button';
    checkBtn.className = 'page-check-btn';
    checkBtn.tabIndex = -1;
    checkBtn.setAttribute('aria-label', 'Select page');
    checkBtn.innerHTML = `
      <svg class="page-check-svg" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path class="page-check-path" d="M3.2 8.4 6.5 11.7 12.8 4.8"></path>
      </svg>
    `;

    const expandBtn = document.createElement('button');
    expandBtn.type = 'button';
    expandBtn.className = 'page-expand-btn';
    expandBtn.setAttribute('aria-label', 'Preview page');
    expandBtn.innerHTML = iconSvg('expand');

    topOverlay.append(checkBtn, expandBtn);

    const bottomOverlay = document.createElement('div');
    bottomOverlay.className = 'page-card-overlay-bottom';

    const numPill = document.createElement('span');
    numPill.className = 'page-num-pill tabular';

    const statePill = document.createElement('button');
    statePill.type = 'button';
    statePill.className = 'state-pill';
    statePill.innerHTML = `
      <span class="state-pill-dot-wrap" aria-hidden="true">
        <span class="dot dot-colour"></span>
        <span class="dot dot-bw"></span>
      </span>
      <span class="state-pill-text">Colour</span>
    `;
    const stateLabel = statePill.querySelector('.state-pill-text') as HTMLElement;

    bottomOverlay.append(numPill, statePill);

    thumbBox.append(skeleton, imgEl, topOverlay, bottomOverlay);
    cardEl.appendChild(thumbBox);

    // Card interactions
    statePill.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onTogglePageMode(pageId);
    });

    expandBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onOpenPreview(pageId, expandBtn);
    });

    checkBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.callbacks.onToggleSelect(pageId, { shift: e.shiftKey });
    });

    cardEl.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0 || this.reorderDrag || (e.target as HTMLElement).closest('button')) return;
      this.reorderDrag = {
        pageId, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, moved: false,
        placeholder: null, grabX: 0, grabY: 0,
      };
    });

    // On touchscreens, scrolling wins unless the user deliberately holds a page.
    // A hold lifts the page; subsequent touch movement reorders it.
    cardEl.addEventListener('touchstart', (e) => {
      if (this.reorderDrag || (e.target as HTMLElement).closest('button')) return;
      const touch = e.changedTouches[0];
      if (!touch) return;
      this.clearLongPress();
      this.touchReorderId = touch.identifier;
      this.reorderDrag = {
        pageId, pointerId: -1, startX: touch.clientX, startY: touch.clientY, moved: false,
        placeholder: null, grabX: 0, grabY: 0,
      };
      this.longPressTimer = window.setTimeout(() => {
        const drag = this.reorderDrag;
        if (!drag || drag.pageId !== pageId || drag.pointerId !== -1) return;
        drag.moved = true;
        this.beginReorder(drag, drag.startX, drag.startY);
      }, 360);
    }, { passive: true });

    cardEl.addEventListener('click', (e) => {
      if (this.suppressNextClick) {
        this.suppressNextClick = false;
        return;
      }
      this.callbacks.onToggleSelect(pageId, { shift: e.shiftKey });
    });

    cardEl.addEventListener('dblclick', (e) => {
      if ((e.target as HTMLElement).closest('button')) return;
      this.callbacks.onOpenPreview(pageId, cardEl);
    });

    cardEl.addEventListener('keydown', (e) => {
      this.handleCardKeydown(e, pageId, cardEl);
    });

    return {
      cardEl,
      thumbBox,
      imgEl,
      checkBtn,
      expandBtn,
      numPill,
      statePill,
      stateLabel,
    };
  }

  private clearLongPress(): void {
    if (this.longPressTimer !== null) {
      window.clearTimeout(this.longPressTimer);
      this.longPressTimer = null;
    }
  }

  private getGridColumnCount(): number {
    const style = window.getComputedStyle(this.gridEl);
    const cols = style.gridTemplateColumns.split(' ').filter(Boolean).length;
    return Math.max(1, cols);
  }

  private handleCardKeydown(e: KeyboardEvent, pageId: string, cardEl: HTMLElement): void {
    const active = this.callbacks.getActivePages();
    const idx = active.findIndex((v) => v.page.id === pageId);
    if (idx === -1) return;

    if (e.key === ' ') {
      e.preventDefault();
      this.callbacks.onToggleSelect(pageId, { shift: e.shiftKey });
      return;
    }

    if (e.key === 'Enter') {
      if ((e.target as HTMLElement) !== cardEl) return;
      e.preventDefault();
      this.callbacks.onOpenPreview(pageId, cardEl);
      return;
    }

    const cols = this.getGridColumnCount();
    let targetIdx: number | null = null;
    if (e.key === 'ArrowRight') targetIdx = idx + 1;
    else if (e.key === 'ArrowLeft') targetIdx = idx - 1;
    else if (e.key === 'ArrowDown') targetIdx = idx + cols;
    else if (e.key === 'ArrowUp') targetIdx = idx - cols;

    if (targetIdx !== null) {
      e.preventDefault();
      const clamped = Math.max(0, Math.min(active.length - 1, targetIdx));
      const targetId = active[clamped].page.id;
      const targetCard = this.cardsById.get(targetId)?.cardEl;
      if (targetCard) {
        targetCard.focus();
      }
      if (e.shiftKey) {
        this.callbacks.onToggleSelect(targetId, { shift: true });
      }
    }
  }

  private bindGridEvents(): void {
    // Desktop marquee selection: starts when pressing on empty space inside gridEl
    this.gridEl.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      if ((e.target as HTMLElement).closest('.page-card')) return;

      const selectedNow = new Set<string>();
      for (const [id, refs] of this.cardsById.entries()) {
        if (refs.cardEl.classList.contains('is-selected')) selectedNow.add(id);
      }

      const additive = e.ctrlKey || e.metaKey || e.shiftKey;
      this.marqueeDrag = {
        startX: e.clientX,
        startY: e.clientY,
        curX: e.clientX,
        curY: e.clientY,
        active: false,
        baseSelected: additive ? selectedNow : new Set<string>(),
        additive,
        rafScroll: null,
      };
    });

    window.addEventListener('pointermove', (e) => {
      const reorder = this.reorderDrag;
      if (e.pointerType === 'mouse' && reorder && reorder.pointerId === e.pointerId) {
        if (!reorder.moved && Math.hypot(e.clientX - reorder.startX, e.clientY - reorder.startY) > 6) {
          reorder.moved = true;
          this.clearLongPress();
          this.beginReorder(reorder, e.clientX, e.clientY);
        }
        if (reorder.moved) this.updateReorderInsertion(e.clientX, e.clientY, reorder);
      }

      const drag = this.marqueeDrag;
      if (!drag) return;

      drag.curX = e.clientX;
      drag.curY = e.clientY;

      if (!drag.active) {
        if (Math.hypot(drag.curX - drag.startX, drag.curY - drag.startY) < 6) return;
        drag.active = true;
        this.marqueeEl.hidden = false;
        this.startMarqueeAutoScroll();
      }

      this.updateMarqueeBox();
    });

    const finishPointer = (e: PointerEvent) => {
      const reorder = this.reorderDrag;
      if (e.pointerType === 'mouse' && reorder && reorder.pointerId === e.pointerId) this.finishReorder();

      const drag = this.marqueeDrag;
      if (!drag) return;
      if (drag.rafScroll !== null) cancelAnimationFrame(drag.rafScroll);
      if (drag.active) {
        this.suppressNextClick = true;
        window.setTimeout(() => {
          this.suppressNextClick = false;
        }, 50);
      }
      this.marqueeEl.hidden = true;
      this.marqueeDrag = null;
    };
    window.addEventListener('pointerup', finishPointer);
    window.addEventListener('pointercancel', finishPointer);

    window.addEventListener('touchmove', (e) => {
      const drag = this.reorderDrag;
      if (!drag || drag.pointerId !== -1 || this.touchReorderId === null) return;
      const touch = Array.from(e.changedTouches).find((item) => item.identifier === this.touchReorderId);
      if (!touch) return;
      if (!drag.moved) {
        if (Math.hypot(touch.clientX - drag.startX, touch.clientY - drag.startY) > 10) {
          this.clearLongPress();
          this.reorderDrag = null;
          this.touchReorderId = null;
        }
        return;
      }
      e.preventDefault();
      this.updateReorderInsertion(touch.clientX, touch.clientY, drag);
    }, { passive: false });
    window.addEventListener('touchend', (e) => {
      if (this.touchReorderId === null || !Array.from(e.changedTouches).some((item) => item.identifier === this.touchReorderId)) return;
      if (this.reorderDrag?.pointerId === -1) this.finishReorder();
      this.clearLongPress();
      this.touchReorderId = null;
    }, { passive: true });
    window.addEventListener('touchcancel', (e) => {
      if (this.touchReorderId === null || !Array.from(e.changedTouches).some((item) => item.identifier === this.touchReorderId)) return;
      if (this.reorderDrag?.pointerId === -1) this.cancelReorder();
      this.clearLongPress();
      this.touchReorderId = null;
    }, { passive: true });
  }

  private finishReorder(): void {
    const reorder = this.reorderDrag;
    if (!reorder) return;
    this.reorderDrag = null;
    this.clearLongPress();
    const source = this.cardsById.get(reorder.pageId)?.cardEl;
    if (reorder.moved && source) {
      if (reorder.placeholder?.parentElement === this.gridEl) {
        this.gridEl.insertBefore(source, reorder.placeholder);
        reorder.placeholder.remove();
      }
      source.classList.remove('is-reordering');
      source.style.removeProperty('position');
      source.style.removeProperty('left');
      source.style.removeProperty('top');
      source.style.removeProperty('width');
      source.style.removeProperty('height');
      source.style.removeProperty('margin');
      source.style.removeProperty('transform');
      const ordered = [...this.gridEl.querySelectorAll<HTMLElement>('.page-card')]
        .map((card) => card.dataset.pageId)
        .filter((id): id is string => Boolean(id));
      this.suppressNextClick = true;
      window.setTimeout(() => { this.suppressNextClick = false; }, 50);
      this.callbacks.onReorderPages(ordered);
    }
  }

  private cancelReorder(): void {
    const reorder = this.reorderDrag;
    if (!reorder) return;
    this.reorderDrag = null;
    this.clearLongPress();
    reorder.placeholder?.remove();
    const source = this.cardsById.get(reorder.pageId)?.cardEl;
    if (!source) return;
    source.classList.remove('is-reordering');
    for (const property of ['position', 'left', 'top', 'width', 'height', 'margin', 'transform']) {
      source.style.removeProperty(property);
    }
  }

  private beginReorder(drag: NonNullable<PageGrid['reorderDrag']>, x: number, y: number): void {
    const source = this.cardsById.get(drag.pageId)?.cardEl;
    if (!source) return;
    const rect = source.getBoundingClientRect();
    const placeholder = document.createElement('div');
    placeholder.className = 'page-drop-placeholder';
    placeholder.setAttribute('aria-hidden', 'true');
    placeholder.style.width = `${rect.width}px`;
    placeholder.style.height = `${rect.height}px`;
    this.gridEl.insertBefore(placeholder, source);
    drag.placeholder = placeholder;
    drag.grabX = x - rect.left;
    drag.grabY = y - rect.top;
    source.classList.add('is-reordering');
    source.style.position = 'fixed';
    source.style.left = `${rect.left}px`;
    source.style.top = `${rect.top}px`;
    source.style.width = `${rect.width}px`;
    source.style.height = `${rect.height}px`;
    source.style.margin = '0';
    source.style.transform = 'scale(1.035)';
    this.moveFloatingCard(drag, x, y);
  }

  private moveFloatingCard(drag: NonNullable<PageGrid['reorderDrag']>, x: number, y: number): void {
    const source = this.cardsById.get(drag.pageId)?.cardEl;
    if (!source) return;
    source.style.left = `${x - drag.grabX}px`;
    source.style.top = `${y - drag.grabY}px`;
  }

  private updateReorderInsertion(x: number, y: number, drag: NonNullable<PageGrid['reorderDrag']>): void {
    const placeholder = drag.placeholder;
    if (!placeholder) return;
    this.moveFloatingCard(drag, x, y);
    let target = document.elementFromPoint(x, y)?.closest<HTMLElement>('.page-card') ?? null;
    if (!target) {
      const gridRect = this.gridEl.getBoundingClientRect();
      if (x < gridRect.left || x > gridRect.right || y < gridRect.top || y > gridRect.bottom) return;
      let nearestDistance = Number.POSITIVE_INFINITY;
      for (const card of this.gridEl.querySelectorAll<HTMLElement>('.page-card')) {
        if (card.dataset.pageId === drag.pageId) continue;
        const rect = card.getBoundingClientRect();
        const distance = Math.hypot(x - (rect.left + rect.width / 2), y - (rect.top + rect.height / 2));
        if (distance < nearestDistance) {
          target = card;
          nearestDistance = distance;
        }
      }
    }
    if (!target || target.dataset.pageId === drag.pageId || target.parentElement !== this.gridEl) return;
    const rect = target.getBoundingClientRect();
    const sameRow = y >= rect.top && y <= rect.bottom;
    const after = sameRow ? x >= rect.left + rect.width / 2 : y >= rect.top + rect.height / 2;
    this.gridEl.insertBefore(placeholder, after ? target.nextElementSibling : target);
  }

  private startMarqueeAutoScroll(): void {
    const tick = () => {
      const drag = this.marqueeDrag;
      if (!drag || !drag.active) return;

      const edge = 64;
      const vh = window.innerHeight;
      let dy = 0;
      if (drag.curY < edge) {
        dy = -Math.ceil(((edge - drag.curY) / edge) * 14);
      } else if (drag.curY > vh - edge) {
        dy = Math.ceil(((drag.curY - (vh - edge)) / edge) * 14);
      }

      if (dy !== 0) {
        window.scrollBy(0, dy);
        drag.startY -= dy;
        this.updateMarqueeBox();
      }

      drag.rafScroll = requestAnimationFrame(tick);
    };
    if (this.marqueeDrag) {
      this.marqueeDrag.rafScroll = requestAnimationFrame(tick);
    }
  }

  private updateMarqueeBox(): void {
    const drag = this.marqueeDrag;
    if (!drag || !drag.active) return;

    const left = Math.min(drag.startX, drag.curX);
    const top = Math.min(drag.startY, drag.curY);
    const width = Math.abs(drag.curX - drag.startX);
    const height = Math.abs(drag.curY - drag.startY);

    this.marqueeEl.style.left = `${left}px`;
    this.marqueeEl.style.top = `${top}px`;
    this.marqueeEl.style.width = `${width}px`;
    this.marqueeEl.style.height = `${height}px`;

    const boxRight = left + width;
    const boxBottom = top + height;

    const next = new Set(drag.baseSelected);
    for (const [id, refs] of this.cardsById.entries()) {
      const r = refs.cardEl.getBoundingClientRect();
      const intersects = !(
        r.right < left ||
        r.left > boxRight ||
        r.bottom < top ||
        r.top > boxBottom
      );
      if (intersects) {
        next.add(id);
      }
    }
    this.callbacks.onSetSelection(next);
  }
}
