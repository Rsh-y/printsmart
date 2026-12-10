import { RenderingCancelledException } from 'pdfjs-dist';
import {
  A4_HEIGHT_PT,
  A4_WIDTH_PT,
  IMAGE_MARGIN_PT,
  THUMBNAIL_CACHE_LIMIT,
  THUMBNAIL_MAX_CONCURRENCY,
} from '../config';
import { PageItem, SourceFile } from '../types';
import { getPdfDocument } from './pdfLoader';

interface ThumbSlot {
  page: PageItem;
  file: SourceFile;
  img: HTMLImageElement;
  cardEl: HTMLElement;
  visible: boolean;
}

export class ThumbnailQueue {
  private slots = new Map<string, ThumbSlot>();
  private cache = new Map<string, string>(); // pageId -> blob object URL (insertion-ordered LRU)
  private pendingIds: string[] = [];
  private activeCount = 0;
  private observer: IntersectionObserver;

  constructor() {
    this.observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const cardEl = entry.target as HTMLElement;
          const pageId = cardEl.dataset.pageId;
          if (!pageId) continue;
          const slot = this.slots.get(pageId);
          if (!slot) continue;

          slot.visible = entry.isIntersecting;
          if (entry.isIntersecting) {
            const cachedUrl = this.cache.get(pageId);
            if (cachedUrl) {
              this.touchLru(pageId, cachedUrl);
              if (slot.img.getAttribute('src') !== cachedUrl) {
                slot.img.src = cachedUrl;
                slot.cardEl.classList.add('has-thumb');
              }
            } else {
              this.enqueue(pageId);
            }
          } else {
            this.removeFromPending(pageId);
          }
        }
        this.pump();
      },
      {
        rootMargin: '420px 0px',
        threshold: 0.01,
      }
    );
  }

  registerCard(page: PageItem, file: SourceFile, cardEl: HTMLElement, img: HTMLImageElement): void {
    const existing = this.slots.get(page.id);
    if (existing && existing.cardEl !== cardEl) {
      this.observer.unobserve(existing.cardEl);
    }

    const slot: ThumbSlot = {
      page,
      file,
      img,
      cardEl,
      visible: existing?.visible ?? false,
    };
    this.slots.set(page.id, slot);

    const cachedUrl = this.cache.get(page.id);
    if (cachedUrl) {
      this.touchLru(page.id, cachedUrl);
      if (img.getAttribute('src') !== cachedUrl) {
        img.src = cachedUrl;
      }
      cardEl.classList.add('has-thumb');
    } else {
      cardEl.classList.remove('has-thumb');
    }

    this.observer.observe(cardEl);
  }

  unregisterCard(pageId: string): void {
    const slot = this.slots.get(pageId);
    if (!slot) return;
    this.observer.unobserve(slot.cardEl);
    this.slots.delete(pageId);
    this.removeFromPending(pageId);
  }

  reobserveAll(): void {
    for (const slot of this.slots.values()) {
      this.observer.unobserve(slot.cardEl);
      this.observer.observe(slot.cardEl);
    }
  }

  pruneExcept(validPageIds: Set<string>): void {
    for (const pageId of [...this.slots.keys()]) {
      if (!validPageIds.has(pageId)) {
        this.unregisterCard(pageId);
      }
    }
    for (const [pageId, url] of [...this.cache.entries()]) {
      if (!validPageIds.has(pageId)) {
        this.cache.delete(pageId);
        URL.revokeObjectURL(url);
      }
    }
  }

  clearAll(): void {
    this.observer.disconnect();
    this.slots.clear();
    this.pendingIds = [];
    for (const url of this.cache.values()) {
      URL.revokeObjectURL(url);
    }
    this.cache.clear();
  }

  getCachedUrl(pageId: string): string | undefined {
    return this.cache.get(pageId);
  }

  private touchLru(pageId: string, url: string): void {
    this.cache.delete(pageId);
    this.cache.set(pageId, url);
  }

  private evictIfNeeded(): void {
    if (this.cache.size <= THUMBNAIL_CACHE_LIMIT) return;

    for (const [pageId, url] of this.cache.entries()) {
      if (this.cache.size <= THUMBNAIL_CACHE_LIMIT) break;
      const slot = this.slots.get(pageId);
      if (slot && slot.visible) continue;

      this.cache.delete(pageId);
      URL.revokeObjectURL(url);
      if (slot) {
        slot.img.removeAttribute('src');
        slot.cardEl.classList.remove('has-thumb');
      }
    }
  }

  private enqueue(pageId: string): void {
    if (this.cache.has(pageId)) return;
    if (!this.pendingIds.includes(pageId)) {
      // Push to end so recently scrolled-into-view items can be popped LIFO first.
      this.pendingIds.push(pageId);
    }
  }

  private removeFromPending(pageId: string): void {
    const idx = this.pendingIds.indexOf(pageId);
    if (idx !== -1) this.pendingIds.splice(idx, 1);
  }

  private pump(): void {
    while (this.activeCount < THUMBNAIL_MAX_CONCURRENCY && this.pendingIds.length > 0) {
      const pageId = this.pendingIds.pop()!;
      const slot = this.slots.get(pageId);
      if (!slot || !slot.visible || this.cache.has(pageId)) continue;

      this.activeCount += 1;
      void this.renderSlot(slot).finally(() => {
        this.activeCount -= 1;
        this.pump();
      });
    }
  }

  private async renderSlot(slot: ThumbSlot): Promise<void> {
    try {
      const blob = await this.renderPageToBlob(slot.page, slot.file, 360);
      if (!blob) return;

      const currentSlot = this.slots.get(slot.page.id);
      if (!currentSlot) return;

      const url = URL.createObjectURL(blob);
      const prev = this.cache.get(slot.page.id);
      if (prev) URL.revokeObjectURL(prev);

      this.touchLru(slot.page.id, url);
      currentSlot.img.src = url;
      currentSlot.cardEl.classList.add('has-thumb');
      this.evictIfNeeded();
    } catch (err) {
      if (!(err instanceof RenderingCancelledException)) {
        console.error('Thumbnail render failed:', err);
      }
    }
  }

  private async renderPageToBlob(
    page: PageItem,
    file: SourceFile,
    targetWidthPx: number
  ): Promise<Blob | null> {
    // Dedicated local canvas per concurrent render task so pdf.js #canvasInUse never collides.
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      console.error('Thumbnail 2D canvas context unavailable');
      return null;
    }

    try {
      if (file.kind === 'image' && file.imageBytes && file.imageMime) {
        const srcBlob = new Blob([file.imageBytes], { type: file.imageMime });
        const bitmap = await createImageBitmap(srcBlob);
        try {
          const aspect = A4_HEIGHT_PT / A4_WIDTH_PT;
          const w = targetWidthPx;
          const h = Math.round(w * aspect);
          canvas.width = w;
          canvas.height = h;
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);

          const marginRatio = IMAGE_MARGIN_PT / A4_WIDTH_PT;
          const marginPx = w * marginRatio;
          const availW = w - marginPx * 2;
          const availH = h - marginPx * 2;
          const scale = Math.min(availW / bitmap.width, availH / bitmap.height);
          const drawW = bitmap.width * scale;
          const drawH = bitmap.height * scale;
          const dx = (w - drawW) / 2;
          const dy = (h - drawH) / 2;
          ctx.drawImage(bitmap, dx, dy, drawW, drawH);
        } finally {
          bitmap.close();
        }
      } else {
        const pdfDoc = getPdfDocument(file.id);
        if (!pdfDoc) {
          console.error('Missing PDFDocumentProxy for file:', file.id);
          return null;
        }
        const pageProxy = await pdfDoc.getPage(page.sourcePageIndex + 1);
        try {
          const baseVp = pageProxy.getViewport({ scale: 1 });
          const scale = targetWidthPx / Math.max(1, baseVp.width);
          const vp = pageProxy.getViewport({ scale });
          canvas.width = Math.max(1, Math.round(vp.width));
          canvas.height = Math.max(1, Math.round(vp.height));
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);

          const task = pageProxy.render({
            canvas,
            viewport: vp,
          });
          await task.promise;
        } finally {
          pageProxy.cleanup();
        }
      }

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', 0.86)
      );
      if (!blob) console.error('Thumbnail canvas.toBlob returned null');
      return blob;
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }
  }

  async renderHighResUrl(page: PageItem, file: SourceFile, maxDimensionPx = 1800): Promise<string | null> {
    const offscreen = document.createElement('canvas');
    const ctx = offscreen.getContext('2d', { alpha: false });
    if (!ctx) return null;

    try {
      if (file.kind === 'image' && file.imageBytes && file.imageMime) {
        const srcBlob = new Blob([file.imageBytes], { type: file.imageMime });
        const bitmap = await createImageBitmap(srcBlob);
        try {
          const w = Math.min(maxDimensionPx, 1200);
          const h = Math.round(w * (A4_HEIGHT_PT / A4_WIDTH_PT));
          offscreen.width = w;
          offscreen.height = h;
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);

          const marginPx = w * (IMAGE_MARGIN_PT / A4_WIDTH_PT);
          const availW = w - marginPx * 2;
          const availH = h - marginPx * 2;
          const scale = Math.min(availW / bitmap.width, availH / bitmap.height);
          const drawW = bitmap.width * scale;
          const drawH = bitmap.height * scale;
          ctx.drawImage(bitmap, (w - drawW) / 2, (h - drawH) / 2, drawW, drawH);
        } finally {
          bitmap.close();
        }
      } else {
        const pdfDoc = getPdfDocument(file.id);
        if (!pdfDoc) return null;
        const pageProxy = await pdfDoc.getPage(page.sourcePageIndex + 1);
        try {
          const baseVp = pageProxy.getViewport({ scale: 1 });
          const maxSide = Math.max(baseVp.width, baseVp.height, 1);
          const scale = Math.min(3, maxDimensionPx / maxSide);
          const vp = pageProxy.getViewport({ scale });
          offscreen.width = Math.max(1, Math.round(vp.width));
          offscreen.height = Math.max(1, Math.round(vp.height));
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, offscreen.width, offscreen.height);

          await pageProxy.render({
            canvas: offscreen,
            viewport: vp,
          }).promise;
        } finally {
          pageProxy.cleanup();
        }
      }

      const blob = await new Promise<Blob | null>((resolve) =>
        offscreen.toBlob(resolve, 'image/png')
      );
      return blob ? URL.createObjectURL(blob) : null;
    } finally {
      offscreen.width = 0;
      offscreen.height = 0;
    }
  }
}
