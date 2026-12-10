import { calculateSavings, formatPageRanges, formatRupees } from '../core/cost';
import { ExportKind, buildOutputPdf } from '../core/pdfBuilder';
import { ActivePageView, AppState, SourceFile } from '../types';
import { iconSvg } from './icons';
import { animateNumberTween } from './motion';

export interface ExportSectionCallbacks {
  getActivePages: () => ActivePageView[];
  getFilesMap: () => Map<string, SourceFile>;
  onToggleSavings: () => void;
  onError: (message: string, suggestion?: string) => void;
}

export class ExportSection {
  private root: HTMLElement;
  private callbacks: ExportSectionCallbacks;

  private colourCard!: HTMLElement;
  private colourCountEl!: HTMLElement;
  private colourRangesEl!: HTMLElement;
  private colourDownloadBtn!: HTMLButtonElement;
  private colourPrintBtn!: HTMLButtonElement;

  private bwCard!: HTMLElement;
  private bwCountEl!: HTMLElement;
  private bwRangesEl!: HTMLElement;
  private bwNoteEl!: HTMLElement;
  private bwDownloadBtn!: HTMLButtonElement;
  private bwPrintBtn!: HTMLButtonElement;

  private assembleHintEl!: HTMLElement;

  private savingsTriggerBtn!: HTMLButtonElement;
  private savingsTriggerLabel!: HTMLElement;
  private savingsCollapsible!: HTMLElement;
  private allColourValEl!: HTMLElement;
  private splitValEl!: HTMLElement;
  private savedMetricEl!: HTMLElement;
  private savedValEl!: HTMLElement;
  private zeroNoteEl!: HTMLElement;
  private barFillEl!: HTMLElement;
  private pctEl!: HTMLElement;
  private breakdownEl!: HTMLElement;

  private lastSavingsValues = {
    open: false,
    allColour: 0,
    split: 0,
    saved: 0,
  };
  private busyKinds = new Set<string>();

  constructor(root: HTMLElement, callbacks: ExportSectionCallbacks) {
    this.root = root;
    this.callbacks = callbacks;
    this.render();
  }

  private render(): void {
    this.root.className = 'export-section';
    this.root.id = 'export-section';
    this.root.innerHTML = `
      <h2 class="section-heading">Your two files</h2>
      <div class="export-grid">
        <article class="export-card" id="exp-colour-card">
          <div class="export-card-head">
            <div class="export-card-title-row">
              <span class="dot dot-colour" aria-hidden="true"></span>
              <h3 class="export-card-title">Print in colour</h3>
            </div>
            <div class="export-card-count tabular" id="exp-colour-count">0 pages</div>
            <div class="export-card-ranges tabular" id="exp-colour-ranges"></div>
          </div>
          <div class="export-card-actions">
            <button type="button" class="btn btn-primary" id="exp-colour-download">
              ${iconSvg('download')}
              <span>Download PDF</span>
            </button>
            <button type="button" class="btn btn-secondary" id="exp-colour-print">
              ${iconSvg('printer')}
              <span>Print</span>
            </button>
          </div>
        </article>

        <article class="export-card" id="exp-bw-card">
          <div class="export-card-head">
            <div class="export-card-title-row">
              <span class="dot dot-bw" aria-hidden="true"></span>
              <h3 class="export-card-title">Print in black and white</h3>
            </div>
            <div class="export-card-count tabular" id="exp-bw-count">0 pages</div>
            <div class="export-card-ranges tabular" id="exp-bw-ranges"></div>
            <div class="export-card-note" id="exp-bw-note" hidden></div>
          </div>
          <div class="export-card-actions">
            <button type="button" class="btn btn-primary" id="exp-bw-download">
              ${iconSvg('download')}
              <span>Download PDF</span>
            </button>
            <button type="button" class="btn btn-secondary" id="exp-bw-print">
              ${iconSvg('printer')}
              <span>Print</span>
            </button>
          </div>
        </article>
      </div>

      <p class="export-assemble-hint" id="exp-assemble-hint" hidden>
        Print both files. Pull each blank from the black and white stack and put the next colour page in its place. The colour file prints in the same order as the blanks.
      </p>

      <p class="export-helper">
        ${iconSvg('info')}
        <span>In the print dialog, choose Colour for the first file and Black &amp; white for the second. Browsers can't set this for you.</span>
      </p>

      <div class="savings-wrap">
        <button
          type="button"
          class="btn btn-secondary savings-trigger"
          id="sav-trigger"
          aria-expanded="false"
          aria-controls="sav-collapse"
        >
          ${iconSvg('receipt')}
          <span id="sav-trigger-label">Show my savings</span>
          ${iconSvg('chevron-down', 'savings-trigger-chevron')}
        </button>

        <div class="collapsible savings-collapsible" id="sav-collapse">
          <div class="collapsible-inner">
            <div class="savings-panel" id="sav-panel">
              <div class="savings-figures">
                <div class="savings-metric">
                  <span class="savings-metric-label">If everything printed in colour</span>
                  <span class="savings-metric-value tabular" id="sav-all-colour">₹0</span>
                </div>
                <div class="savings-metric">
                  <span class="savings-metric-label">Your split</span>
                  <span class="savings-metric-value tabular" id="sav-split">₹0</span>
                </div>
                <div class="savings-metric" id="sav-saved-metric">
                  <span class="savings-metric-label">You saved</span>
                  <span class="savings-metric-value is-saved tabular" id="sav-saved">₹0</span>
                </div>
              </div>

              <div class="savings-zero-note" id="sav-zero-note" hidden>
                No savings on this document yet. Mark more pages as B&amp;W to save.
              </div>

              <div class="savings-bar-block">
                <div class="savings-bar-track" aria-hidden="true">
                  <div class="savings-bar-fill" id="sav-bar-fill"></div>
                </div>
                <div class="savings-bar-meta">
                  <span>Split vs all-colour cost</span>
                  <span class="savings-pct tabular" id="sav-pct"></span>
                </div>
              </div>

              <div class="savings-breakdown" id="sav-breakdown"></div>
            </div>
          </div>
        </div>
      </div>
    `;

    this.colourCard = this.root.querySelector('#exp-colour-card')!;
    this.colourCountEl = this.root.querySelector('#exp-colour-count')!;
    this.colourRangesEl = this.root.querySelector('#exp-colour-ranges')!;
    this.colourDownloadBtn = this.root.querySelector('#exp-colour-download')!;
    this.colourPrintBtn = this.root.querySelector('#exp-colour-print')!;

    this.bwCard = this.root.querySelector('#exp-bw-card')!;
    this.bwCountEl = this.root.querySelector('#exp-bw-count')!;
    this.bwRangesEl = this.root.querySelector('#exp-bw-ranges')!;
    this.bwNoteEl = this.root.querySelector('#exp-bw-note')!;
    this.bwDownloadBtn = this.root.querySelector('#exp-bw-download')!;
    this.bwPrintBtn = this.root.querySelector('#exp-bw-print')!;

    this.assembleHintEl = this.root.querySelector('#exp-assemble-hint')!;

    this.savingsTriggerBtn = this.root.querySelector('#sav-trigger')!;
    this.savingsTriggerLabel = this.root.querySelector('#sav-trigger-label')!;
    this.savingsCollapsible = this.root.querySelector('#sav-collapse')!;
    this.allColourValEl = this.root.querySelector('#sav-all-colour')!;
    this.splitValEl = this.root.querySelector('#sav-split')!;
    this.savedMetricEl = this.root.querySelector('#sav-saved-metric')!;
    this.savedValEl = this.root.querySelector('#sav-saved')!;
    this.zeroNoteEl = this.root.querySelector('#sav-zero-note')!;
    this.barFillEl = this.root.querySelector('#sav-bar-fill')!;
    this.pctEl = this.root.querySelector('#sav-pct')!;
    this.breakdownEl = this.root.querySelector('#sav-breakdown')!;

    this.bindEvents();
  }

  private bindEvents(): void {
    this.colourDownloadBtn.addEventListener('click', () =>
      void this.handleExport('colour', 'download', this.colourDownloadBtn)
    );
    this.colourPrintBtn.addEventListener('click', () =>
      void this.handleExport('colour', 'print', this.colourPrintBtn)
    );
    this.bwDownloadBtn.addEventListener('click', () =>
      void this.handleExport('bw', 'download', this.bwDownloadBtn)
    );
    this.bwPrintBtn.addEventListener('click', () =>
      void this.handleExport('bw', 'print', this.bwPrintBtn)
    );
    this.savingsTriggerBtn.addEventListener('click', () => this.callbacks.onToggleSavings());
  }

  pulseBwCard(): void {
    this.bwCard.classList.remove('is-pulse');
    void this.bwCard.offsetWidth;
    this.bwCard.classList.add('is-pulse');
    window.setTimeout(() => this.bwCard.classList.remove('is-pulse'), 700);
  }

  private setButtonProgress(btn: HTMLButtonElement, fraction: number): void {
    const circumference = 2 * Math.PI * 6;
    const offset = circumference * (1 - Math.max(0, Math.min(1, fraction)));
    const label = btn.dataset.action === 'print' ? 'Preparing...' : 'Building...';
    btn.innerHTML = `
      <svg class="btn-progress-ring" viewBox="0 0 16 16" aria-hidden="true">
        <circle class="btn-progress-track" cx="8" cy="8" r="6" fill="none" stroke-width="2"></circle>
        <circle class="btn-progress-fill" cx="8" cy="8" r="6" fill="none" stroke-width="2"
          stroke-dasharray="${circumference.toFixed(2)}"
          stroke-dashoffset="${offset.toFixed(2)}"></circle>
      </svg>
      <span>${label}</span>
    `;
  }

  private restoreButtonLabel(btn: HTMLButtonElement, kind: ExportKind, action: 'download' | 'print', showDone: boolean): void {
    const defaultIcon = action === 'download' ? 'download' : 'printer';
    const defaultText = action === 'download' ? 'Download PDF' : 'Print';

    if (showDone) {
      btn.innerHTML = `${iconSvg('check')}<span>${action === 'download' ? 'Downloaded' : 'Ready'}</span>`;
      window.setTimeout(() => {
        if (!this.busyKinds.has(`${kind}:${action}`)) {
          btn.innerHTML = `${iconSvg(defaultIcon)}<span>${defaultText}</span>`;
        }
      }, 1500);
    } else {
      btn.innerHTML = `${iconSvg(defaultIcon)}<span>${defaultText}</span>`;
    }
  }

  private async handleExport(
    kind: ExportKind,
    action: 'download' | 'print',
    btn: HTMLButtonElement
  ): Promise<void> {
    const key = `${kind}:${action}`;
    if (this.busyKinds.has(key)) return;

    const state = this.lastState;
    if (!state) return;

    const activePages = this.callbacks.getActivePages();
    const filesById = this.callbacks.getFilesMap();

    this.busyKinds.add(key);
    btn.dataset.action = action;
    btn.disabled = true;
    this.setButtonProgress(btn, 0.05);

    try {
      const pdfBytes = await buildOutputPdf({
        kind,
        activePages,
        filesById,
        options: state.options,
        onProgress: (f) => this.setButtonProgress(btn, f),
      });

      const blob = new Blob([pdfBytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);

      if (action === 'download') {
        const a = document.createElement('a');
        a.href = url;
        a.download = kind === 'colour' ? 'print-colour.pdf' : 'print-bw.pdf';
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      } else {
        this.printPdfBlobUrl(url);
      }

      this.restoreButtonLabel(btn, kind, action, true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/memory|allocation/i.test(msg)) {
        this.callbacks.onError(
          'Browser ran out of memory while building the PDF.',
          'Try closing other tabs or exporting fewer pages.'
        );
      } else {
        this.callbacks.onError('Could not build the PDF.', msg);
      }
      this.restoreButtonLabel(btn, kind, action, false);
    } finally {
      this.busyKinds.delete(key);
      if (this.lastState) this.update(this.lastState);
    }
  }

  private printPdfBlobUrl(blobUrl: string): void {
    try {
      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '1px';
      iframe.style.height = '1px';
      iframe.style.opacity = '0';
      iframe.style.pointerEvents = 'none';
      iframe.setAttribute('aria-hidden', 'true');
      iframe.src = blobUrl;

      let cleaned = false;
      const cleanup = () => {
        if (cleaned) return;
        cleaned = true;
        window.setTimeout(() => {
          iframe.remove();
          URL.revokeObjectURL(blobUrl);
        }, 120_000);
      };

      iframe.addEventListener('load', () => {
        try {
          const win = iframe.contentWindow;
          if (!win) throw new Error('No iframe window');
          win.focus();
          win.print();
          cleanup();
        } catch {
          iframe.remove();
          window.open(blobUrl, '_blank', 'noopener');
          window.setTimeout(() => URL.revokeObjectURL(blobUrl), 120_000);
        }
      });

      document.body.appendChild(iframe);
    } catch {
      window.open(blobUrl, '_blank', 'noopener');
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 120_000);
    }
  }

  private lastState: AppState | null = null;

  update(state: AppState): void {
    this.lastState = state;
    const active = this.callbacks.getActivePages();

    const colourNums: number[] = [];
    const bwNums: number[] = [];
    for (const v of active) {
      if (v.page.mode === 'colour') colourNums.push(v.activeNumber);
      else bwNums.push(v.activeNumber);
    }

    const colourCount = colourNums.length;
    const bwCount = bwNums.length;
    const placeholdersOn = state.options.placeholdersEnabled;

    // Colour card
    const colourDisabled = colourCount === 0;
    this.colourCard.classList.toggle('is-disabled', colourDisabled);
    this.colourCountEl.textContent = colourDisabled
      ? 'Nothing to print here'
      : `${colourCount} ${colourCount === 1 ? 'page' : 'pages'}`;
    this.colourRangesEl.textContent = colourDisabled ? '' : `Pages ${formatPageRanges(colourNums)}`;
    if (!this.busyKinds.has('colour:download')) this.colourDownloadBtn.disabled = colourDisabled;
    if (!this.busyKinds.has('colour:print')) this.colourPrintBtn.disabled = colourDisabled;

    // B&W card
    const hasBwBlanks = placeholdersOn && colourCount > 0;
    const bwDisabled = bwCount === 0 && !hasBwBlanks;
    this.bwCard.classList.toggle('is-disabled', bwDisabled);

    if (bwDisabled) {
      this.bwCountEl.textContent = 'Nothing to print here';
      this.bwRangesEl.textContent = '';
      this.bwNoteEl.hidden = true;
    } else if (hasBwBlanks) {
      const pagePart = `${bwCount} ${bwCount === 1 ? 'page' : 'pages'}`;
      const blankPart = `${colourCount} blank ${colourCount === 1 ? 'placeholder' : 'placeholders'}`;
      this.bwCountEl.textContent = `${pagePart} + ${blankPart}`;
      this.bwRangesEl.textContent = `replace sheets ${formatPageRanges(colourNums)}`;
      if (bwCount === 0) {
        this.bwNoteEl.textContent = 'This file would be entirely blank.';
        this.bwNoteEl.hidden = false;
      } else {
        this.bwNoteEl.hidden = true;
      }
    } else {
      this.bwCountEl.textContent = `${bwCount} ${bwCount === 1 ? 'page' : 'pages'}`;
      this.bwRangesEl.textContent = `Pages ${formatPageRanges(bwNums)}`;
      this.bwNoteEl.hidden = true;
    }

    if (!this.busyKinds.has('bw:download')) this.bwDownloadBtn.disabled = bwDisabled;
    if (!this.busyKinds.has('bw:print')) this.bwPrintBtn.disabled = bwDisabled;

    this.assembleHintEl.hidden = !(placeholdersOn && colourCount > 0);

    // Savings reveal
    this.savingsTriggerBtn.setAttribute('aria-expanded', String(state.savingsOpen));
    this.savingsTriggerLabel.textContent = state.savingsOpen ? 'Hide savings' : 'Show my savings';
    this.savingsCollapsible.classList.toggle('is-open', state.savingsOpen);

    if (!state.savingsOpen) {
      this.lastSavingsValues.open = false;
      this.barFillEl.style.width = '0%';
      this.pctEl.classList.remove('is-visible');
      return;
    }

    const breakdown = calculateSavings(state.pages, state.options);
    const justOpened = !this.lastSavingsValues.open;

    const fromAllColour = justOpened ? 0 : this.lastSavingsValues.allColour;
    const fromSplit = justOpened ? 0 : this.lastSavingsValues.split;
    const fromSaved = justOpened ? 0 : this.lastSavingsValues.saved;
    const dur = justOpened ? 700 : 280;

    animateNumberTween(this.allColourValEl, fromAllColour, breakdown.allColourCost, formatRupees, dur);
    animateNumberTween(this.splitValEl, fromSplit, breakdown.splitCost, formatRupees, dur);

    if (breakdown.saved > 0) {
      this.savedMetricEl.hidden = false;
      this.zeroNoteEl.hidden = true;
      animateNumberTween(this.savedValEl, fromSaved, breakdown.saved, formatRupees, dur);
    } else {
      this.savedMetricEl.hidden = true;
      this.zeroNoteEl.hidden = false;
    }

    const ratioPct =
      breakdown.allColourCost > 0
        ? Math.min(100, Math.max(0, (breakdown.splitCost / breakdown.allColourCost) * 100))
        : 100;

    if (justOpened) {
      this.barFillEl.style.width = '0%';
      this.pctEl.classList.remove('is-visible');
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          this.barFillEl.style.width = `${ratioPct.toFixed(1)}%`;
          if (breakdown.saved > 0) {
            this.pctEl.textContent = `${breakdown.percentSaved}% less`;
            this.pctEl.classList.add('is-visible');
          } else {
            this.pctEl.textContent = '';
          }
        });
      });
    } else {
      this.barFillEl.style.width = `${ratioPct.toFixed(1)}%`;
      if (breakdown.saved > 0) {
        this.pctEl.textContent = `${breakdown.percentSaved}% less`;
        this.pctEl.classList.add('is-visible');
      } else {
        this.pctEl.textContent = '';
        this.pctEl.classList.remove('is-visible');
      }
    }

    const items: string[] = [
      `${breakdown.colourCount} colour ${breakdown.colourCount === 1 ? 'page' : 'pages'} x ${formatRupees(breakdown.colourPrice)} = ${formatRupees(breakdown.colourCost)}`,
      `${breakdown.bwCount} B&W ${breakdown.bwCount === 1 ? 'page' : 'pages'} x ${formatRupees(breakdown.bwPrice)} = ${formatRupees(breakdown.bwCost)}`,
    ];
    if (placeholdersOn && breakdown.placeholderCount > 0) {
      items.push(
        `${breakdown.placeholderCount} blank ${breakdown.placeholderCount === 1 ? 'placeholder' : 'placeholders'} x ${formatRupees(breakdown.effectiveBlankPrice)} = ${formatRupees(breakdown.placeholderCost)}`
      );
    }
    this.breakdownEl.innerHTML = '';
    for (const text of items) {
      const span = document.createElement('span');
      span.textContent = text;
      this.breakdownEl.appendChild(span);
    }

    this.lastSavingsValues = {
      open: true,
      allColour: breakdown.allColourCost,
      split: breakdown.splitCost,
      saved: breakdown.saved,
    };
  }
}
