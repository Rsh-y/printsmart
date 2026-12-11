import '@fontsource-variable/inter';
import './styles/tokens.css';
import './styles/main.css';

import { APP_NAME } from './config';
import {
  loadInputFiles,
  releaseAllPdfDocuments,
  releasePdfDocument,
  releaseUnusedPdfDocuments,
} from './core/pdfLoader';
import { Store } from './core/store';
import { ThumbnailQueue } from './core/thumbnailQueue';
import { PageItem } from './types';
import { ExportSection } from './ui/exportSection';
import { iconSvg, monogramSvg } from './ui/icons';
import { Lightbox } from './ui/lightbox';
import { prefersReducedMotion, triggerRoll } from './ui/motion';
import { OptionsPanel } from './ui/optionsPanel';
import { PageGrid } from './ui/pageGrid';
import { ToastManager } from './ui/toasts';

document.title = APP_NAME;

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js')
      .then((reg) => reg.update().catch(() => undefined))
      .catch(() => undefined);
  });
}

const store = new Store();
const thumbnails = new ThumbnailQueue();

const appRoot = document.getElementById('app')!;
appRoot.innerHTML = `
  <header class="topbar" id="topbar">
    <div class="topbar-inner">
      <button
        type="button"
        class="brand"
        id="brand-home-btn"
        aria-label="${APP_NAME} — return to home and clear workspace"
      >
        ${monogramSvg()}
        <span>${APP_NAME}</span>
      </button>
      <div class="topbar-right">
        <div class="privacy-pill" title="All files stay in your browser. Nothing is uploaded.">
          ${iconSvg('lock')}
          <span class="privacy-pill-text">On-device. Nothing uploaded.</span>
        </div>
        <button
          type="button"
          class="theme-toggle"
          id="theme-toggle"
          aria-label="Toggle light or dark theme"
        >
          ${iconSvg('sun', 'icon-sun')}
          ${iconSvg('moon', 'icon-moon')}
        </button>
      </div>
    </div>
  </header>

  <input
    type="file"
    id="file-input"
    class="sr-only"
    multiple
    accept=".pdf,.docx,.pptx,.xlsx,.jpg,.jpeg,.png,.webp,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.presentationml.presentation,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,image/jpeg,image/png,image/webp"
  />

  <main class="app-shell">
    <div class="load-progress" id="load-progress" hidden>
      <div class="load-progress-inner" role="status" aria-live="polite">
        <span id="load-progress-label">Loading files...</span>
        <small class="load-progress-note">Large files may take longer. Time remaining is an estimate; keep this tab open while it converts.</small>
        <div class="load-progress-track">
          <div class="load-progress-fill" id="load-progress-fill" style="width: 0%"></div>
        </div>
        <button type="button" class="btn btn-secondary load-progress-cancel" id="load-progress-cancel">Cancel</button>
      </div>
    </div>

    <section class="empty-state" id="empty-state" aria-label="Upload documents">
      <h1 class="empty-headline">Print in colour only where it counts.</h1>
      <p class="empty-subline">Add your documents, mark the colour pages, get two PDFs ready to print.</p>

      <div class="dropzone-wrap">
        <button type="button" class="dropzone" id="empty-dropzone">
          <svg class="dropzone-border" aria-hidden="true">
            <rect x="1" y="1" rx="13" style="width: calc(100% - 2px); height: calc(100% - 2px);"></rect>
          </svg>
          <span class="dropzone-icon">${iconSvg('upload')}</span>
          <span class="dropzone-title">Drop files here or browse</span>
          <span class="dropzone-hint">PDF, DOCX, PPTX, XLSX, JPG, PNG, WebP. Files are processed on this device.</span>
          <span class="dropzone-cta">
            ${iconSvg('plus')}
            <span>Choose files</span>
          </span>
        </button>
      </div>

      <div class="steps-grid" aria-label="How it works">
        <div class="step-card">
          <span class="step-num">1</span>
          <h2 class="step-card-title">Add files</h2>
          <p class="step-card-desc">Drop documents or images together, browse, or paste directly. Multiple files merge in order.</p>
        </div>
        <div class="step-card">
          <span class="step-num">2</span>
          <h2 class="step-card-title">Mark pages</h2>
          <p class="step-card-desc">Pages are sorted into Colour and B&amp;W automatically. Preview, toggle, or remove any page.</p>
        </div>
        <div class="step-card">
          <span class="step-num">3</span>
          <h2 class="step-card-title">Print two PDFs</h2>
          <p class="step-card-desc">Export separate Colour and B&amp;W PDFs with optional page numbers or blank placeholders.</p>
        </div>
      </div>

      <div class="inline-feedback" id="inline-feedback" role="alert" hidden>
        <div>
          <div id="inline-feedback-msg"></div>
          <div class="inline-feedback-sub" id="inline-feedback-sub"></div>
        </div>
        <button type="button" class="toast-close-btn" id="inline-feedback-close" aria-label="Dismiss error">
          ${iconSvg('close')}
        </button>
      </div>
    </section>

    <section class="workspace" id="workspace" hidden>
      <div class="summary-strip" id="summary-strip">
        <div class="summary-inner">
          <div class="summary-stats" aria-live="polite">
            <div class="stat-pill">
              <span class="dot dot-colour" aria-hidden="true"></span>
              <span>Colour</span>
              <span class="stat-num" id="stat-colour">0</span>
            </div>
            <div class="stat-pill">
              <span class="dot dot-bw" aria-hidden="true"></span>
              <span>B&amp;W</span>
              <span class="stat-num" id="stat-bw">0</span>
            </div>
            <div class="removed-wrap" id="removed-wrap" hidden>
              <button
                type="button"
                class="stat-pill stat-pill-btn"
                id="stat-removed-btn"
                aria-expanded="false"
                aria-controls="removed-tray"
              >
                <span>Removed</span>
                <span class="stat-num" id="stat-removed">0</span>
              </button>
              <div class="popover popover-left removed-tray" id="removed-tray" role="dialog" aria-label="Removed pages" hidden>
                <div class="removed-tray-head">
                  <span class="popover-title" style="margin: 0;">Removed pages</span>
                  <button type="button" class="btn btn-text" id="restore-all-btn" style="min-height: 28px; padding: 0 8px;">
                    Restore all
                  </button>
                </div>
                <div class="removed-tray-grid" id="removed-tray-grid"></div>
              </div>
            </div>
          </div>

          <div class="summary-actions">
            <div class="summary-startover-wrap">
              <button
                type="button"
                class="btn btn-text"
                id="startover-btn"
                aria-expanded="false"
                aria-controls="startover-popover"
              >
                Start over
              </button>
              <div class="popover popover-right" id="startover-popover" role="dialog" aria-label="Confirm start over" hidden>
                <p class="popover-title">Start over?</p>
                <p class="popover-desc">Clears all loaded files and resets your page selections.</p>
                <div class="popover-actions">
                  <button type="button" class="btn btn-ghost" id="startover-cancel">Cancel</button>
                  <button type="button" class="btn btn-primary" id="startover-confirm">Clear all</button>
                </div>
              </div>
            </div>

            <button type="button" class="btn btn-ghost" id="add-files-btn">
              ${iconSvg('plus')}
              <span class="btn-add-files-label">Add files</span>
            </button>
            <button type="button" class="btn btn-primary summary-export-desktop" id="export-jump-btn">
              <span>Export</span>
            </button>
          </div>
        </div>
      </div>

      <div class="workspace-main">
        <div class="files-row" id="files-row" aria-label="Source files"></div>

        <div class="grid-toolbar" id="grid-toolbar">
          <span class="grid-hint" id="grid-hint">Click cards to select, or drag a thumbnail to reorder pages.</span>
          <button type="button" class="btn btn-text set-all-bw" id="set-all-bw-btn">
            Set all to B&amp;W
          </button>
        </div>

        <p class="accuracy-notice" id="accuracy-notice" role="note">
          ${iconSvg('warning')}
          <span>Automatic colour detection may not be 100% accurate and can miss small or subtle colour elements. Please review your pages before printing.</span>
        </p>

        <div class="page-grid" id="page-grid"></div>

        <div class="removed-all-empty" id="removed-all-empty" hidden>
          <h2 class="removed-all-title">All pages removed</h2>
          <p class="removed-all-desc">Restore removed pages to keep editing, or add more files.</p>
          <div class="removed-all-actions">
            <button type="button" class="btn btn-primary" id="empty-restore-btn">Restore removed pages</button>
            <button type="button" class="btn btn-ghost" id="empty-add-btn">
              ${iconSvg('plus')}
              <span>Add files</span>
            </button>
          </div>
        </div>

        <div id="options-mount"></div>
        <div id="export-mount"></div>
        <p class="format-notice" role="note">
          ${iconSvg('warning')}
          <span>DOCX, PPTX, and XLSX pages are converted to images in your browser. Fonts, spacing, charts, and spreadsheet print layouts may differ from the originals. Please compare converted pages with your files before printing.</span>
        </p>
      </div>
    </section>
  </main>

  <div class="action-bar" id="action-bar" role="toolbar" aria-label="Selection actions">
    <span class="action-bar-count tabular">
      <span id="action-count">0</span> selected
    </span>
    <span class="action-bar-divider" aria-hidden="true"></span>
    <div class="action-bar-group">
      <button type="button" class="btn btn-text" id="act-colour">
        <span class="dot dot-colour" aria-hidden="true"></span>
        <span>Colour</span>
        <kbd class="kbd-hint">C</kbd>
      </button>
      <button type="button" class="btn btn-text" id="act-bw">
        <span class="dot dot-bw" aria-hidden="true"></span>
        <span>B&amp;W</span>
        <kbd class="kbd-hint">B</kbd>
      </button>
      <button type="button" class="btn btn-text btn-danger-ghost" id="act-remove">
        ${iconSvg('trash')}
        <span>Remove</span>
        <kbd class="kbd-hint">Del</kbd>
      </button>
    </div>
    <span class="action-bar-divider" aria-hidden="true"></span>
    <button type="button" class="btn btn-text btn-icon" id="act-clear" aria-label="Clear selection">
      ${iconSvg('close')}
    </button>
  </div>

  <div class="mobile-export-sticky is-hidden" id="mobile-export-sticky">
    <button type="button" class="btn btn-primary" id="mobile-export-btn">
      <span>Export two PDFs</span>
    </button>
  </div>

  <div class="marquee-box" id="marquee-box" hidden></div>
  <div class="window-drop-banner" id="window-drop-banner" aria-hidden="true">
    <div class="window-drop-pill">
      ${iconSvg('upload')}
      <span>Drop files to add pages</span>
    </div>
  </div>
  <div class="toast-stack" id="toast-stack" aria-live="polite"></div>
  <div id="lightbox-mount"></div>
`;

// DOM references
const topbarEl = document.getElementById('topbar')!;
const brandHomeBtn = document.getElementById('brand-home-btn') as HTMLButtonElement;
const themeToggleBtn = document.getElementById('theme-toggle') as HTMLButtonElement;
const fileInput = document.getElementById('file-input') as HTMLInputElement;
const loadProgressEl = document.getElementById('load-progress')!;
const loadProgressLabelEl = document.getElementById('load-progress-label')!;
const loadProgressFillEl = document.getElementById('load-progress-fill')!;
const loadProgressCancelBtn = document.getElementById('load-progress-cancel') as HTMLButtonElement;

const emptyStateEl = document.getElementById('empty-state')!;
const emptyDropzoneBtn = document.getElementById('empty-dropzone') as HTMLButtonElement;
const inlineFeedbackEl = document.getElementById('inline-feedback')!;
const inlineFeedbackMsgEl = document.getElementById('inline-feedback-msg')!;
const inlineFeedbackSubEl = document.getElementById('inline-feedback-sub')!;
const inlineFeedbackCloseBtn = document.getElementById('inline-feedback-close') as HTMLButtonElement;

const workspaceEl = document.getElementById('workspace')!;
const statColourEl = document.getElementById('stat-colour')!;
const statBwEl = document.getElementById('stat-bw')!;
const removedWrapEl = document.getElementById('removed-wrap')!;
const statRemovedBtn = document.getElementById('stat-removed-btn') as HTMLButtonElement;
const statRemovedEl = document.getElementById('stat-removed')!;
const removedTrayEl = document.getElementById('removed-tray')!;
const removedTrayGridEl = document.getElementById('removed-tray-grid')!;
const restoreAllBtn = document.getElementById('restore-all-btn') as HTMLButtonElement;

const startOverBtn = document.getElementById('startover-btn') as HTMLButtonElement;
const startOverPopover = document.getElementById('startover-popover')!;
const startOverCancel = document.getElementById('startover-cancel') as HTMLButtonElement;
const startOverConfirm = document.getElementById('startover-confirm') as HTMLButtonElement;
const addFilesBtn = document.getElementById('add-files-btn') as HTMLButtonElement;
const exportJumpBtn = document.getElementById('export-jump-btn') as HTMLButtonElement;

const filesRowEl = document.getElementById('files-row')!;
const gridToolbarEl = document.getElementById('grid-toolbar')!;
const accuracyNoticeEl = document.getElementById('accuracy-notice')!;
const gridHintEl = document.getElementById('grid-hint')!;
const setAllBwBtn = document.getElementById('set-all-bw-btn') as HTMLButtonElement;
const pageGridEl = document.getElementById('page-grid')!;
const removedAllEmptyEl = document.getElementById('removed-all-empty')!;
const emptyRestoreBtn = document.getElementById('empty-restore-btn') as HTMLButtonElement;
const emptyAddBtn = document.getElementById('empty-add-btn') as HTMLButtonElement;

const actionBarEl = document.getElementById('action-bar')!;
const actionCountEl = document.getElementById('action-count')!;
const actColourBtn = document.getElementById('act-colour') as HTMLButtonElement;
const actBwBtn = document.getElementById('act-bw') as HTMLButtonElement;
const actRemoveBtn = document.getElementById('act-remove') as HTMLButtonElement;
const actClearBtn = document.getElementById('act-clear') as HTMLButtonElement;

const mobileExportSticky = document.getElementById('mobile-export-sticky')!;
const mobileExportBtn = document.getElementById('mobile-export-btn') as HTMLButtonElement;

const marqueeBoxEl = document.getElementById('marquee-box')!;
const windowDropBanner = document.getElementById('window-drop-banner')!;
const toastStackEl = document.getElementById('toast-stack')!;

const toasts = new ToastManager(toastStackEl);

function getFilesMap(): Map<string, ReturnType<typeof store.getState>['files'][number]> {
  return new Map(store.getState().files.map((f) => [f.id, f]));
}

function triggerUndoWithToast(): void {
  const undoneLabel = store.undo();
  if (undoneLabel) {
    toasts.show({ message: `Undid: ${undoneLabel}`, kind: 'info', durationMs: 3000 });
  }
}

function showRemovalUndoToast(message: string): void {
  toasts.show({
    message,
    kind: 'undo',
    durationMs: 8000,
    onUndo: () => {
      store.undo();
    },
  });
}

const pageGrid = new PageGrid(pageGridEl, marqueeBoxEl, thumbnails, {
  getFilesMap,
  getActivePages: () => store.getActivePages(),
  onToggleSelect: (id, opts) => store.toggleSelection(id, opts),
  onSetSelection: (ids, anchor) => store.setSelectedIds(ids, anchor),
  onSelectAll: () => store.selectAllActive(),
  onClearSelection: () => store.clearSelection(),
  onTogglePageMode: (id) => {
    const nextMode = store.toggleSinglePageMode(id);
    if (nextMode) pageGrid.pulsePages([id]);
  },
  onSetSelectedMode: (mode) => {
    const ids = [...store.getState().selectedIds];
    const changed = store.setPagesMode(ids, mode, true);
    if (changed.length > 0) pageGrid.pulsePages(changed);
  },
  onRemoveSelected: () => {
    const ids = [...store.getState().selectedIds];
    const removed = store.removePages(ids);
    if (removed > 0) {
      showRemovalUndoToast(`${removed} ${removed === 1 ? 'page' : 'pages'} removed`);
    }
  },
  onOpenPreview: (id, triggerEl) => lightbox.open(id, triggerEl),
  onReorderPages: (ids) => store.reorderActivePages(ids),
});

const lightbox = new Lightbox(
  document.getElementById('lightbox-mount')!,
  thumbnails,
  {
    getActivePages: () => store.getActivePages(),
    getFile: (fileId) => store.getState().files.find((f) => f.id === fileId),
    onSetMode: (pageId, mode) => {
      store.setPagesMode([pageId], mode, false);
    },
    onRemovePage: (pageId) => {
      const removed = store.removePages([pageId]);
      if (removed > 0) {
        showRemovalUndoToast('1 page removed');
      }
    },
    getOriginCard: (pageId) => pageGrid.getCardElement(pageId),
  }
);

const optionsPanel = new OptionsPanel(document.getElementById('options-mount')!, {
  onToggleOpen: () => store.toggleOptionsOpen(),
  onUpdateOptions: (patch) => store.updateOptions(patch),
  onPlaceholdersEnabled: () => exportSection.pulseBwCard(),
});

const exportSection = new ExportSection(document.getElementById('export-mount')!, {
  getActivePages: () => store.getActivePages(),
  getFilesMap,
  onToggleSavings: () => store.toggleSavingsOpen(),
  onError: (message, suggestion) =>
    toasts.show({ message, subMessage: suggestion, kind: 'error' }),
});

// Track export section visibility on mobile so sticky Export button hides when Export is on screen
let exportInView = false;
const exportObserver = new IntersectionObserver(
  (entries) => {
    exportInView = entries.some((e) => e.isIntersecting);
    updateMobileStickyExport();
  },
  { threshold: 0.15 }
);
exportObserver.observe(document.getElementById('export-section')!);

function updateMobileStickyExport(): void {
  const s = store.getState();
  const activeCount = s.pages.filter((p) => !p.removed).length;
  const shouldHide =
    s.files.length === 0 || activeCount === 0 || s.selectedIds.size > 0 || exportInView;
  mobileExportSticky.classList.toggle('is-hidden', shouldHide);
}

// Popovers open state
let startOverOpen = false;
let removedTrayOpen = false;

function setStartOverOpen(open: boolean): void {
  startOverOpen = open;
  startOverBtn.setAttribute('aria-expanded', String(open));
  startOverPopover.hidden = !open;
}

function setRemovedTrayOpen(open: boolean): void {
  removedTrayOpen = open;
  statRemovedBtn.setAttribute('aria-expanded', String(open));
  removedTrayEl.hidden = !open;
  if (open) renderRemovedTray();
}

function renderRemovedTray(): void {
  const removed = store.getRemovedPages();
  removedTrayGridEl.innerHTML = '';

  const activeNumbersBefore = new Map<string, number>();
  let num = 1;
  for (const p of store.getState().pages) {
    if (!p.removed) num += 1;
    else activeNumbersBefore.set(p.id, num);
  }

  for (const page of removed) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'removed-thumb-btn';
    btn.setAttribute('aria-label', 'Restore page');

    const img = document.createElement('img');
    img.className = 'removed-thumb-img';
    img.alt = '';
    const cached = thumbnails.getCachedUrl(page.id);
    if (cached) {
      img.src = cached;
    } else {
      const file = store.getState().files.find((f) => f.id === page.fileId);
      if (file) {
        void thumbnails.renderHighResUrl(page, file, 200).then((url) => {
          if (url && img.isConnected) img.src = url;
          else if (url) URL.revokeObjectURL(url);
        });
      }
    }

    const label = document.createElement('span');
    label.className = 'removed-thumb-label';
    label.textContent = `Restore (before p.${activeNumbersBefore.get(page.id) ?? 1})`;

    btn.append(img, label);
    btn.addEventListener('click', () => {
      store.restorePages([page.id]);
      if (store.getRemovedPages().length === 0) {
        setRemovedTrayOpen(false);
      } else {
        renderRemovedTray();
      }
    });
    removedTrayGridEl.appendChild(btn);
  }
}

let wasWorkspaceVisible = false;
let emptyTransitionTimer: number | null = null;
let lastFilesKey = '';

function renderFilesChips(state: ReturnType<typeof store.getState>): void {
  const key = state.files.map((f) => `${f.id}:${f.pageCount}`).join('|');
  if (key === lastFilesKey) return;
  lastFilesKey = key;

  filesRowEl.innerHTML = '';
  for (const file of state.files) {
    const chip = document.createElement('div');
    chip.className = 'file-chip';

    const iconWrap = document.createElement('span');
    iconWrap.innerHTML = iconSvg('file', 'icon-file');

    const name = document.createElement('span');
    name.className = 'file-chip-name';
    name.title = file.name;
    name.textContent = file.name;

    const count = document.createElement('span');
    count.className = 'file-chip-count';
    count.textContent = `${file.pageCount}p`;

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'file-chip-remove';
    removeBtn.setAttribute('aria-label', `Remove ${file.name}`);
    removeBtn.innerHTML = iconSvg('close');
    removeBtn.addEventListener('click', () => {
      const label = store.removeFile(file.id);
      if (label) showRemovalUndoToast(label);
    });

    chip.append(iconWrap.firstElementChild!, name, count, removeBtn);
    filesRowEl.appendChild(chip);
  }
}

function render(state: ReturnType<typeof store.getState>): void {
  // Loading progress
  loadProgressEl.hidden = !state.loadProgress.active;
  if (state.loadProgress.active) {
    loadProgressLabelEl.textContent = state.loadProgress.label;
    const pct =
      state.loadProgress.total > 0
        ? Math.round((state.loadProgress.completed / state.loadProgress.total) * 100)
        : 0;
    loadProgressFillEl.style.width = `${Math.max(4, pct)}%`;
  }

  // Inline error in empty state
  if (state.inlineError) {
    inlineFeedbackEl.hidden = false;
    inlineFeedbackMsgEl.textContent = state.inlineError.message;
    inlineFeedbackSubEl.textContent = state.inlineError.suggestion;
  } else {
    inlineFeedbackEl.hidden = true;
  }

  const hasFiles = state.files.length > 0;
  if (hasFiles && !wasWorkspaceVisible) {
    wasWorkspaceVisible = true;
    if (emptyTransitionTimer !== null) window.clearTimeout(emptyTransitionTimer);
    emptyStateEl.classList.add('is-leaving');
    const delay = prefersReducedMotion() ? 80 : 240;
    emptyTransitionTimer = window.setTimeout(() => {
      emptyStateEl.hidden = true;
      emptyStateEl.classList.remove('is-leaving');
      workspaceEl.hidden = false;
      requestAnimationFrame(() => thumbnails.reobserveAll());
    }, delay);
  } else if (!hasFiles && wasWorkspaceVisible) {
    wasWorkspaceVisible = false;
    if (emptyTransitionTimer !== null) window.clearTimeout(emptyTransitionTimer);
    workspaceEl.hidden = true;
    emptyStateEl.hidden = false;
    emptyStateEl.classList.remove('is-leaving');
  }

  // Cleanup PDF documents and thumbnail cache for files no longer referenced in state or undoStack
  const liveFileIds = new Set<string>(state.files.map((f) => f.id));
  const livePageIds = new Set<string>(state.pages.map((p) => p.id));
  for (const undoEntry of state.undoStack) {
    for (const f of undoEntry.files) liveFileIds.add(f.id);
    for (const p of undoEntry.pages) livePageIds.add(p.id);
  }
  thumbnails.pruneExcept(livePageIds);
  releaseUnusedPdfDocuments(liveFileIds);

  if (!hasFiles) {
    renderFilesChips(state);
    pageGrid.update(state);
    document.body.classList.remove('has-selection');
    actionBarEl.classList.remove('is-visible');
    updateMobileStickyExport();
    return;
  }

  // Summary counters
  let colourCount = 0;
  let bwCount = 0;
  let removedCount = 0;
  for (const p of state.pages) {
    if (p.removed) removedCount += 1;
    else if (p.mode === 'colour') colourCount += 1;
    else bwCount += 1;
  }

  triggerRoll(statColourEl, String(colourCount));
  triggerRoll(statBwEl, String(bwCount));
  removedWrapEl.hidden = removedCount === 0;
  triggerRoll(statRemovedEl, String(removedCount));
  if (removedCount === 0 && removedTrayOpen) {
    setRemovedTrayOpen(false);
  } else if (removedTrayOpen) {
    renderRemovedTray();
  }

  renderFilesChips(state);

  const activeCount = colourCount + bwCount;
  const selCount = state.selectedIds.size;

  document.body.classList.toggle('has-selection', selCount > 0);
  actionBarEl.classList.toggle('is-visible', selCount > 0);
  triggerRoll(actionCountEl, String(selCount));

  gridToolbarEl.hidden = activeCount === 0;
  accuracyNoticeEl.hidden = activeCount === 0;
  removedAllEmptyEl.hidden = activeCount > 0;
  pageGridEl.hidden = activeCount === 0;

  if (selCount > 0) {
    gridHintEl.textContent = `${selCount} ${selCount === 1 ? 'page' : 'pages'} selected`;
    setAllBwBtn.hidden = true;
  } else {
    gridHintEl.textContent = 'Tap pages to select. Drag to reorder; on phones, hold a page briefly, then drag.';
    setAllBwBtn.hidden = activeCount === 0;
    setAllBwBtn.disabled = colourCount === 0;
  }

  pageGrid.update(state);
  optionsPanel.update(state);
  exportSection.update(state);
  lightbox.syncAfterStateChange();
  updateMobileStickyExport();

  void liveFileIds;
}

store.subscribe(render);
render(store.getState());

// File ingestion pipeline
let activeLoadController: AbortController | null = null;

async function ingestFiles(fileList: FileList | File[]): Promise<void> {
  const incoming = Array.from(fileList);
  if (incoming.length === 0 || activeLoadController) return;
  const controller = new AbortController();
  activeLoadController = controller;

  store.setLoadProgress({
    active: true,
    label: `Reading ${incoming.length === 1 ? incoming[0].name : `${incoming.length} files`}...`,
    completed: 0,
    total: 1,
  });

  try {
    const result = await loadInputFiles(incoming, (completed, total, label) => {
      store.setLoadProgress({ active: true, label, completed, total });
    }, controller.signal);

    if (result.files.length > 0 && result.pages.length > 0) {
      store.appendLoadedFiles(result.files, result.pages);
    }

    if (result.errors.length > 0) {
      const first = result.errors[0];
      if (store.getState().files.length === 0) {
        store.setInlineError(first);
      }
      for (const err of result.errors) {
        toasts.show({
          message: err.message,
          subMessage: err.suggestion,
          kind: 'error',
        });
      }
    }
  } catch (err) {
    if (!(err instanceof DOMException && err.name === 'AbortError')) throw err;
    toasts.show({ message: 'File processing cancelled.', kind: 'info', durationMs: 3000 });
  } finally {
    if (activeLoadController === controller) activeLoadController = null;
    store.setLoadProgress({ active: false, label: '', completed: 0, total: 0 });
  }
}

loadProgressCancelBtn.addEventListener('click', () => activeLoadController?.abort());

// Event wiring
window.addEventListener(
  'scroll',
  () => {
    topbarEl.classList.toggle('is-scrolled', window.scrollY > 6);
  },
  { passive: true }
);

themeToggleBtn.addEventListener('click', () => store.toggleTheme());

const openPicker = () => {
  fileInput.value = '';
  fileInput.click();
};

emptyDropzoneBtn.addEventListener('click', openPicker);
addFilesBtn.addEventListener('click', openPicker);
emptyAddBtn.addEventListener('click', openPicker);

fileInput.addEventListener('change', () => {
  if (fileInput.files && fileInput.files.length > 0) {
    void ingestFiles(fileInput.files);
  }
});

inlineFeedbackCloseBtn.addEventListener('click', () => store.setInlineError(null));

// Drag & Drop across the whole window
let dragDepth = 0;

function hasDraggedFiles(e: DragEvent): boolean {
  return Boolean(e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files'));
}

window.addEventListener('dragenter', (e) => {
  if (!hasDraggedFiles(e)) return;
  e.preventDefault();
  dragDepth += 1;
  if (store.getState().files.length === 0) {
    emptyDropzoneBtn.classList.add('is-dragover');
  } else {
    windowDropBanner.classList.add('is-visible');
  }
});

window.addEventListener('dragover', (e) => {
  if (!hasDraggedFiles(e)) return;
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
});

window.addEventListener('dragleave', (e) => {
  if (!hasDraggedFiles(e)) return;
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) {
    emptyDropzoneBtn.classList.remove('is-dragover');
    windowDropBanner.classList.remove('is-visible');
  }
});

window.addEventListener('drop', (e) => {
  if (!hasDraggedFiles(e)) return;
  e.preventDefault();
  dragDepth = 0;
  emptyDropzoneBtn.classList.remove('is-dragover');
  windowDropBanner.classList.remove('is-visible');
  if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
    void ingestFiles(e.dataTransfer.files);
  }
});

// Paste files / images
window.addEventListener('paste', (e) => {
  const target = e.target as HTMLElement | null;
  if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
  const files = e.clipboardData?.files;
  if (files && files.length > 0) {
    e.preventDefault();
    void ingestFiles(files);
  }
});

// Summary & Toolbar controls
setAllBwBtn.addEventListener('click', () => {
  const changed = store.setAllActiveToBw();
  if (changed.length > 0) {
    pageGrid.pulsePages(changed);
  }
});

const scrollToExport = () => {
  document.getElementById('export-section')?.scrollIntoView({
    behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    block: 'start',
  });
};

exportJumpBtn.addEventListener('click', scrollToExport);
mobileExportBtn.addEventListener('click', scrollToExport);

statRemovedBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  setStartOverOpen(false);
  setRemovedTrayOpen(!removedTrayOpen);
});

restoreAllBtn.addEventListener('click', () => {
  store.restoreAllRemoved();
  setRemovedTrayOpen(false);
});

emptyRestoreBtn.addEventListener('click', () => {
  store.restoreAllRemoved();
});

function performStartOver(): void {
  setStartOverOpen(false);
  setRemovedTrayOpen(false);
  if (lightbox.isOpen()) lightbox.close();
  const files = store.getState().files;
  for (const f of files) {
    releasePdfDocument(f.id);
  }
  releaseAllPdfDocuments();
  thumbnails.clearAll();
  store.startOver();
  window.scrollTo({ top: 0, behavior: 'auto' });
}

brandHomeBtn.addEventListener('click', () => {
  performStartOver();
});

startOverBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  setRemovedTrayOpen(false);
  setStartOverOpen(!startOverOpen);
});

startOverCancel.addEventListener('click', () => setStartOverOpen(false));
startOverConfirm.addEventListener('click', performStartOver);

document.addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  if (startOverOpen && !t.closest('.summary-startover-wrap')) {
    setStartOverOpen(false);
  }
  if (removedTrayOpen && !t.closest('#removed-wrap')) {
    setRemovedTrayOpen(false);
  }
});

// Floating action bar actions
actColourBtn.addEventListener('click', () => {
  const ids = [...store.getState().selectedIds];
  const changed = store.setPagesMode(ids, 'colour', true);
  if (changed.length > 0) pageGrid.pulsePages(changed);
});

actBwBtn.addEventListener('click', () => {
  const ids = [...store.getState().selectedIds];
  const changed = store.setPagesMode(ids, 'bw', true);
  if (changed.length > 0) pageGrid.pulsePages(changed);
});

actRemoveBtn.addEventListener('click', () => {
  const ids = [...store.getState().selectedIds];
  const removed = store.removePages(ids);
  if (removed > 0) {
    showRemovalUndoToast(`${removed} ${removed === 1 ? 'page' : 'pages'} removed`);
  }
});

actClearBtn.addEventListener('click', () => store.clearSelection());

// Global keyboard shortcuts
window.addEventListener('keydown', (e) => {
  if (lightbox.isOpen()) return;

  const target = e.target as HTMLElement | null;
  if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
    return;
  }

  const mod = e.metaKey || e.ctrlKey;
  if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) {
    if (store.getState().undoStack.length > 0) {
      e.preventDefault();
      triggerUndoWithToast();
    }
    return;
  }

  if (store.getState().files.length === 0) return;

  if (mod && e.key.toLowerCase() === 'a') {
    e.preventDefault();
    store.selectAllActive();
    return;
  }

  if (e.key === 'Escape') {
    if (startOverOpen) {
      setStartOverOpen(false);
      return;
    }
    if (removedTrayOpen) {
      setRemovedTrayOpen(false);
      return;
    }
    if (store.getState().selectedIds.size > 0) {
      e.preventDefault();
      store.clearSelection();
    }
    return;
  }

  const selIds = [...store.getState().selectedIds];
  if (selIds.length === 0) return;

  if (e.key === 'c' || e.key === 'C') {
    e.preventDefault();
    const changed = store.setPagesMode(selIds, 'colour', true);
    if (changed.length > 0) pageGrid.pulsePages(changed);
  } else if (e.key === 'b' || e.key === 'B') {
    e.preventDefault();
    const changed = store.setPagesMode(selIds, 'bw', true);
    if (changed.length > 0) pageGrid.pulsePages(changed);
  } else if (e.key === 'Delete' || e.key === 'Backspace') {
    e.preventDefault();
    const removed = store.removePages(selIds);
    if (removed > 0) {
      showRemovalUndoToast(`${removed} ${removed === 1 ? 'page' : 'pages'} removed`);
    }
  }
});

// Warn before leaving tab only when files are loaded
window.addEventListener('beforeunload', (e) => {
  if (store.getState().files.length > 0) {
    e.preventDefault();
  }
});

// Keep PageItem type referenced cleanly
export type { PageItem };
