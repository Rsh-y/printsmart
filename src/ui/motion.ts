export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function captureCardRects(gridEl: HTMLElement): Map<string, DOMRect> {
  const rects = new Map<string, DOMRect>();
  if (prefersReducedMotion()) return rects;
  const cards = gridEl.querySelectorAll<HTMLElement>('.page-card[data-page-id]');
  for (const card of cards) {
    const id = card.dataset.pageId;
    if (id) rects.set(id, card.getBoundingClientRect());
  }
  return rects;
}

export function playFlipReflow(gridEl: HTMLElement, beforeRects: Map<string, DOMRect>): void {
  if (prefersReducedMotion() || beforeRects.size === 0) return;

  const cards = gridEl.querySelectorAll<HTMLElement>('.page-card[data-page-id]');
  const animations: Array<{ el: HTMLElement; dx: number; dy: number }> = [];

  for (const card of cards) {
    const id = card.dataset.pageId;
    if (!id) continue;
    const prev = beforeRects.get(id);
    if (!prev) continue;
    const next = card.getBoundingClientRect();
    const dx = prev.left - next.left;
    const dy = prev.top - next.top;
    if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
      animations.push({ el: card, dx, dy });
    }
  }

  if (animations.length === 0) return;

  for (const item of animations) {
    item.el.style.transition = 'none';
    item.el.style.transform = `translate(${item.dx}px, ${item.dy}px)`;
  }

  // Force layout once before playing all transforms cleanly together.
  void gridEl.offsetWidth;

  requestAnimationFrame(() => {
    for (const item of animations) {
      item.el.style.transition = 'transform 260ms var(--ease-out)';
      item.el.style.transform = '';
      const cleanup = () => {
        item.el.style.transition = '';
        item.el.removeEventListener('transitionend', cleanup);
      };
      item.el.addEventListener('transitionend', cleanup, { once: true });
    }
  });
}

export function triggerRoll(el: HTMLElement, nextText: string): void {
  if (el.textContent === nextText) return;
  el.textContent = nextText;
  if (prefersReducedMotion()) return;
  el.classList.remove('is-rolling');
  void el.offsetWidth;
  el.classList.add('is-rolling');
}

const activeTweens = new WeakMap<HTMLElement, number>();

export function animateNumberTween(
  el: HTMLElement,
  from: number,
  to: number,
  formatter: (val: number) => string,
  durationMs = 700
): void {
  const prevRaf = activeTweens.get(el);
  if (prevRaf !== undefined) {
    cancelAnimationFrame(prevRaf);
    activeTweens.delete(el);
  }

  if (prefersReducedMotion() || Math.abs(to - from) < 0.001) {
    el.textContent = formatter(to);
    return;
  }

  const start = performance.now();
  const step = (now: number) => {
    const t = Math.min(1, (now - start) / durationMs);
    const eased = 1 - Math.pow(1 - t, 3);
    const current = from + (to - from) * eased;
    el.textContent = formatter(t >= 1 ? to : current);
    if (t < 1) {
      const raf = requestAnimationFrame(step);
      activeTweens.set(el, raf);
    } else {
      activeTweens.delete(el);
    }
  };
  const raf = requestAnimationFrame(step);
  activeTweens.set(el, raf);
}
