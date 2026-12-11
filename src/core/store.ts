import {
  DEFAULT_BW_PRICE,
  DEFAULT_COLOUR_PRICE,
  MAX_UNDO_STACK,
  STORAGE_KEYS,
} from '../config';
import {
  ActivePageView,
  AppState,
  LoadError,
  LoadProgress,
  OptionsState,
  PageItem,
  PageMode,
  SourceFile,
  ThemeMode,
  UndoEntry,
} from '../types';

function readStoredNumber(key: string, fallback: number): number {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function readStoredNullableNumber(key: string): number | null {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null || raw === '') return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* Ignore storage errors in restricted environments. */
  }
}

function readInitialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(STORAGE_KEYS.theme);
    return saved === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

export function createInitialState(): AppState {
  return {
    theme: readInitialTheme(),
    files: [],
    pages: [],
    selectedIds: new Set<string>(),
    lastAnchorId: null,
    touchSelectMode: false,
    undoStack: [],
    optionsOpen: false,
    options: {
      colourPrice: readStoredNumber(STORAGE_KEYS.colourPrice, DEFAULT_COLOUR_PRICE),
      bwPrice: readStoredNumber(STORAGE_KEYS.bwPrice, DEFAULT_BW_PRICE),
      blankPrice: readStoredNullableNumber(STORAGE_KEYS.blankPrice),
      pageNumbersEnabled: false,
      pageNumberPos: 'center',
      pageNumberFormat: 'number',
      pageNumberStart: 1,
      pageNumberSkipFirst: false,
      placeholdersEnabled: false,
      placeholderLabels: false,
    },
    savingsOpen: false,
    loadProgress: {
      active: false,
      label: '',
      completed: 0,
      total: 0,
    },
    inlineError: null,
  };
}

export type Listener = (state: AppState) => void;

export class Store {
  private state: AppState;
  private listeners = new Set<Listener>();

  constructor() {
    this.state = createInitialState();
    this.applyThemeAttribute(this.state.theme, false);
  }

  getState(): AppState {
    return this.state;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }

  private pushUndo(label: string): UndoEntry[] {
    const entry: UndoEntry = {
      label,
      files: [...this.state.files],
      pages: this.state.pages.map((p) => ({ ...p })),
      selectedIds: [...this.state.selectedIds],
    };
    const next = [...this.state.undoStack, entry];
    return next.length > MAX_UNDO_STACK ? next.slice(next.length - MAX_UNDO_STACK) : next;
  }

  private applyThemeAttribute(theme: ThemeMode, animate: boolean): void {
    const root = document.documentElement;
    if (animate) {
      root.setAttribute('data-theme-transition', 'true');
      window.setTimeout(() => root.removeAttribute('data-theme-transition'), 240);
    }
    if (theme === 'light') {
      root.setAttribute('data-theme', 'light');
    } else {
      root.removeAttribute('data-theme');
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', theme === 'light' ? '#F7F7F5' : '#0B0B0C');
    }
  }

  toggleTheme(): void {
    const next: ThemeMode = this.state.theme === 'dark' ? 'light' : 'dark';
    writeStorage(STORAGE_KEYS.theme, next);
    this.applyThemeAttribute(next, true);
    this.state = { ...this.state, theme: next };
    this.emit();
  }

  setLoadProgress(progress: LoadProgress): void {
    this.state = { ...this.state, loadProgress: progress };
    this.emit();
  }

  setInlineError(error: LoadError | null): void {
    this.state = { ...this.state, inlineError: error };
    this.emit();
  }

  appendLoadedFiles(newFiles: SourceFile[], newPages: PageItem[]): void {
    if (newFiles.length === 0 || newPages.length === 0) return;
    this.state = {
      ...this.state,
      files: [...this.state.files, ...newFiles],
      pages: [...this.state.pages, ...newPages],
      inlineError: null,
    };
    this.emit();
  }

  removeFile(fileId: string): string | null {
    const target = this.state.files.find((f) => f.id === fileId);
    if (!target) return null;
    const label = `Removed ${target.name}`;
    const undoStack = this.pushUndo(label);
    const removedPageIds = new Set(
      this.state.pages.filter((p) => p.fileId === fileId).map((p) => p.id)
    );
    const nextSelected = new Set(this.state.selectedIds);
    for (const id of removedPageIds) nextSelected.delete(id);

    this.state = {
      ...this.state,
      files: this.state.files.filter((f) => f.id !== fileId),
      pages: this.state.pages.filter((p) => p.fileId !== fileId),
      selectedIds: nextSelected,
      lastAnchorId:
        this.state.lastAnchorId && removedPageIds.has(this.state.lastAnchorId)
          ? null
          : this.state.lastAnchorId,
      undoStack,
    };
    this.emit();
    return label;
  }

  setSelectedIds(ids: Set<string>, anchorId?: string | null): void {
    this.state = {
      ...this.state,
      selectedIds: ids,
      lastAnchorId: anchorId !== undefined ? anchorId : this.state.lastAnchorId,
      touchSelectMode: ids.size > 0 ? this.state.touchSelectMode : false,
    };
    this.emit();
  }

  toggleSelection(pageId: string, options?: { shift?: boolean; touchLongPress?: boolean }): void {
    const active = this.getActivePages();
    const indexById = new Map(active.map((v, i) => [v.page.id, i]));
    if (!indexById.has(pageId)) return;

    const next = new Set(this.state.selectedIds);
    if (options?.shift && this.state.lastAnchorId && indexById.has(this.state.lastAnchorId)) {
      const a = indexById.get(this.state.lastAnchorId)!;
      const b = indexById.get(pageId)!;
      const [lo, hi] = a <= b ? [a, b] : [b, a];
      for (let i = lo; i <= hi; i += 1) {
        next.add(active[i].page.id);
      }
    } else if (options?.touchLongPress) {
      next.add(pageId);
    } else if (next.has(pageId)) {
      next.delete(pageId);
    } else {
      next.add(pageId);
    }

    this.state = {
      ...this.state,
      selectedIds: next,
      lastAnchorId: pageId,
      touchSelectMode: options?.touchLongPress ? true : next.size > 0 ? this.state.touchSelectMode : false,
    };
    this.emit();
  }

  selectAllActive(): void {
    const next = new Set(this.getActivePages().map((v) => v.page.id));
    this.state = { ...this.state, selectedIds: next };
    this.emit();
  }

  clearSelection(): void {
    if (this.state.selectedIds.size === 0 && !this.state.touchSelectMode) return;
    this.state = {
      ...this.state,
      selectedIds: new Set<string>(),
      touchSelectMode: false,
    };
    this.emit();
  }

  setPagesMode(pageIds: string[], mode: PageMode, clearSelectionAfter = true): string[] {
    const targetSet = new Set(pageIds);
    const changedIds: string[] = [];
    for (const p of this.state.pages) {
      if (!p.removed && targetSet.has(p.id) && p.mode !== mode) {
        changedIds.push(p.id);
      }
    }
    if (changedIds.length === 0) {
      if (clearSelectionAfter && this.state.selectedIds.size > 0) {
        this.clearSelection();
      }
      return [];
    }

    const label = `${changedIds.length} ${changedIds.length === 1 ? 'page' : 'pages'} set to ${mode === 'colour' ? 'Colour' : 'B&W'}`;
    const undoStack = this.pushUndo(label);
    const pages = this.state.pages.map((p) =>
      !p.removed && targetSet.has(p.id) ? { ...p, mode } : p
    );

    this.state = {
      ...this.state,
      pages,
      selectedIds: clearSelectionAfter ? new Set<string>() : this.state.selectedIds,
      touchSelectMode: clearSelectionAfter ? false : this.state.touchSelectMode,
      undoStack,
    };
    this.emit();
    return changedIds;
  }

  toggleSinglePageMode(pageId: string): PageMode | null {
    const target = this.state.pages.find((p) => p.id === pageId && !p.removed);
    if (!target) return null;
    const nextMode: PageMode = target.mode === 'colour' ? 'bw' : 'colour';
    this.setPagesMode([pageId], nextMode, false);
    return nextMode;
  }

  setAllActiveToBw(): string[] {
    const activeIds = this.state.pages.filter((p) => !p.removed).map((p) => p.id);
    return this.setPagesMode(activeIds, 'bw', true);
  }

  removePages(pageIds: string[]): number {
    const targetSet = new Set(pageIds);
    const toRemove = this.state.pages.filter((p) => !p.removed && targetSet.has(p.id));
    if (toRemove.length === 0) return 0;

    const label = `${toRemove.length} ${toRemove.length === 1 ? 'page' : 'pages'} removed`;
    const undoStack = this.pushUndo(label);
    const pages = this.state.pages.map((p) =>
      targetSet.has(p.id) ? { ...p, removed: true } : p
    );
    const nextSelected = new Set(this.state.selectedIds);
    for (const id of targetSet) nextSelected.delete(id);

    this.state = {
      ...this.state,
      pages,
      selectedIds: nextSelected,
      touchSelectMode: nextSelected.size > 0 ? this.state.touchSelectMode : false,
      lastAnchorId:
        this.state.lastAnchorId && targetSet.has(this.state.lastAnchorId)
          ? null
          : this.state.lastAnchorId,
      undoStack,
    };
    this.emit();
    return toRemove.length;
  }

  restorePages(pageIds: string[]): number {
    const targetSet = new Set(pageIds);
    const toRestore = this.state.pages.filter((p) => p.removed && targetSet.has(p.id));
    if (toRestore.length === 0) return 0;

    const label = `${toRestore.length} ${toRestore.length === 1 ? 'page' : 'pages'} restored`;
    const undoStack = this.pushUndo(label);
    const pages = this.state.pages.map((p) =>
      targetSet.has(p.id) ? { ...p, removed: false } : p
    );
    this.state = { ...this.state, pages, undoStack };
    this.emit();
    return toRestore.length;
  }

  restoreAllRemoved(): number {
    const removedIds = this.state.pages.filter((p) => p.removed).map((p) => p.id);
    return this.restorePages(removedIds);
  }

  reorderActivePages(orderedIds: string[]): void {
    const active = this.state.pages.filter((page) => !page.removed);
    if (orderedIds.length !== active.length) return;
    const byId = new Map(active.map((page) => [page.id, page]));
    if (new Set(orderedIds).size !== active.length || orderedIds.some((id) => !byId.has(id))) return;
    if (active.every((page, index) => page.id === orderedIds[index])) return;

    const undoStack = this.pushUndo('Pages reordered');
    let nextActiveIndex = 0;
    const pages = this.state.pages.map((page) =>
      page.removed ? page : byId.get(orderedIds[nextActiveIndex++])!
    );
    this.state = { ...this.state, pages, undoStack };
    this.emit();
  }

  undo(): string | null {
    if (this.state.undoStack.length === 0) return null;
    const stack = [...this.state.undoStack];
    const entry = stack.pop()!;
    this.state = {
      ...this.state,
      files: entry.files,
      pages: entry.pages,
      selectedIds: new Set(entry.selectedIds),
      touchSelectMode: false,
      undoStack: stack,
    };
    this.emit();
    return entry.label;
  }

  toggleOptionsOpen(): void {
    this.state = { ...this.state, optionsOpen: !this.state.optionsOpen };
    this.emit();
  }

  updateOptions(patch: Partial<OptionsState>): void {
    const next: OptionsState = { ...this.state.options, ...patch };
    if (patch.colourPrice !== undefined) {
      writeStorage(STORAGE_KEYS.colourPrice, String(next.colourPrice));
    }
    if (patch.bwPrice !== undefined) {
      writeStorage(STORAGE_KEYS.bwPrice, String(next.bwPrice));
    }
    if (patch.blankPrice !== undefined) {
      writeStorage(
        STORAGE_KEYS.blankPrice,
        next.blankPrice === null ? null : String(next.blankPrice)
      );
    }
    this.state = { ...this.state, options: next };
    this.emit();
  }

  toggleSavingsOpen(): void {
    this.state = { ...this.state, savingsOpen: !this.state.savingsOpen };
    this.emit();
  }

  startOver(): void {
    this.state = {
      ...this.state,
      files: [],
      pages: [],
      selectedIds: new Set<string>(),
      lastAnchorId: null,
      touchSelectMode: false,
      undoStack: [],
      savingsOpen: false,
      inlineError: null,
      loadProgress: { active: false, label: '', completed: 0, total: 0 },
    };
    this.emit();
  }

  getActivePages(): ActivePageView[] {
    const result: ActivePageView[] = [];
    let num = 1;
    for (const page of this.state.pages) {
      if (!page.removed) {
        result.push({ page, activeNumber: num });
        num += 1;
      }
    }
    return result;
  }

  getRemovedPages(): PageItem[] {
    return this.state.pages.filter((p) => p.removed);
  }
}
