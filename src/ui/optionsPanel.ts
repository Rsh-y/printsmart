import { AppState, OptionsState, PageNumberFormat, PageNumberPosition } from '../types';
import { iconSvg } from './icons';

export interface OptionsPanelCallbacks {
  onToggleOpen: () => void;
  onUpdateOptions: (patch: Partial<OptionsState>) => void;
  onPlaceholdersEnabled: () => void;
}

export class OptionsPanel {
  private root: HTMLElement;
  private callbacks: OptionsPanelCallbacks;

  private toggleBtn!: HTMLButtonElement;
  private mainCollapsible!: HTMLElement;
  private colourPriceInput!: HTMLInputElement;
  private bwPriceInput!: HTMLInputElement;

  private pageNumSwitch!: HTMLButtonElement;
  private pageNumCollapsible!: HTMLElement;
  private posButtons: HTMLButtonElement[] = [];
  private fmtButtons: HTMLButtonElement[] = [];
  private startInput!: HTMLInputElement;
  private skipFirstCheck!: HTMLInputElement;
  private cornerNumEl!: HTMLElement;

  private placeholderSwitch!: HTMLButtonElement;
  private placeholderCollapsible!: HTMLElement;
  private blankPriceInput!: HTMLInputElement;
  private labelPlaceholdersCheck!: HTMLInputElement;

  private prevPlaceholdersEnabled = false;

  constructor(root: HTMLElement, callbacks: OptionsPanelCallbacks) {
    this.root = root;
    this.callbacks = callbacks;
    this.render();
  }

  private render(): void {
    this.root.className = 'options-section';
    this.root.innerHTML = `
      <div class="surface-panel">
        <button
          type="button"
          class="options-toggle"
          id="opt-toggle"
          aria-expanded="false"
          aria-controls="opt-body-wrap"
        >
          <span class="options-toggle-left">
            ${iconSvg('sliders')}
            <span>Options</span>
          </span>
          ${iconSvg('chevron-down', 'options-chevron')}
        </button>

        <div class="collapsible" id="opt-body-wrap">
          <div class="collapsible-inner">
            <div class="options-body">
              <div class="option-group">
                <div class="option-label-col">
                  <span class="option-title">Shop prices</span>
                  <span class="option-desc">Used only when you reveal your savings summary.</span>
                </div>
                <div class="price-grid">
                  <div class="stepper-field">
                    <label class="stepper-label" for="opt-price-colour">Colour page</label>
                    <div class="stepper">
                      <button type="button" class="stepper-btn" data-step="colour:-1" aria-label="Decrease colour page price">-</button>
                      <span class="stepper-prefix" aria-hidden="true">₹</span>
                      <input
                        id="opt-price-colour"
                        class="stepper-input tabular"
                        type="number"
                        min="0"
                        step="1"
                        inputmode="decimal"
                      />
                      <button type="button" class="stepper-btn" data-step="colour:1" aria-label="Increase colour page price">+</button>
                    </div>
                  </div>
                  <div class="stepper-field">
                    <label class="stepper-label" for="opt-price-bw">B&amp;W page</label>
                    <div class="stepper">
                      <button type="button" class="stepper-btn" data-step="bw:-1" aria-label="Decrease black and white page price">-</button>
                      <span class="stepper-prefix" aria-hidden="true">₹</span>
                      <input
                        id="opt-price-bw"
                        class="stepper-input tabular"
                        type="number"
                        min="0"
                        step="1"
                        inputmode="decimal"
                      />
                      <button type="button" class="stepper-btn" data-step="bw:1" aria-label="Increase black and white page price">+</button>
                    </div>
                  </div>
                </div>
              </div>

              <div class="option-group">
                <div class="option-row">
                  <div class="option-label-col">
                    <span class="option-title" id="opt-pnum-label">Page numbers</span>
                    <span class="option-desc">Stamp original-order numbers on pages so the two stacks are easy to reassemble.</span>
                  </div>
                  <button
                    type="button"
                    class="switch"
                    id="opt-pnum-switch"
                    role="switch"
                    aria-checked="false"
                    aria-labelledby="opt-pnum-label"
                  ></button>
                </div>

                <div class="collapsible" id="opt-pnum-wrap">
                  <div class="collapsible-inner">
                    <div class="subcontrols">
                      <div class="subcontrols-row">
                        <div class="subcontrol-item">
                          <span class="subcontrol-label">Position</span>
                          <div class="segmented" role="group" aria-label="Page number position">
                            <button type="button" class="seg-btn" data-pos="left" aria-pressed="false">Left</button>
                            <button type="button" class="seg-btn" data-pos="center" aria-pressed="true">Centre</button>
                            <button type="button" class="seg-btn" data-pos="right" aria-pressed="false">Right</button>
                          </div>
                        </div>

                        <div class="subcontrol-item">
                          <span class="subcontrol-label">Format</span>
                          <div class="segmented" role="group" aria-label="Page number format">
                            <button type="button" class="seg-btn tabular" data-fmt="number" aria-pressed="true">3</button>
                            <button type="button" class="seg-btn tabular" data-fmt="number-of-total" aria-pressed="false">3 of 30</button>
                          </div>
                        </div>

                        <div class="subcontrol-item">
                          <label class="subcontrol-label" for="opt-pnum-start">Start number</label>
                          <div class="stepper">
                            <button type="button" class="stepper-btn" data-step="start:-1" aria-label="Decrease start page number">-</button>
                            <input
                              id="opt-pnum-start"
                              class="stepper-input tabular"
                              type="number"
                              min="1"
                              step="1"
                              inputmode="numeric"
                            />
                            <button type="button" class="stepper-btn" data-step="start:1" aria-label="Increase start page number">+</button>
                          </div>
                        </div>
                      </div>

                      <div class="subcontrols-row" style="justify-content: space-between;">
                        <label class="check-row">
                          <input type="checkbox" class="check-input" id="opt-pnum-skip" />
                          <span>Skip first page</span>
                        </label>

                        <div class="corner-preview" aria-hidden="true">
                          <span class="subcontrol-label">Preview</span>
                          <div class="corner-sheet">
                            <div class="corner-lines">
                              <div class="corner-line" style="width: 78%;"></div>
                              <div class="corner-line" style="width: 56%;"></div>
                            </div>
                            <div class="corner-num" id="opt-corner-num" data-pos="center">3</div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div class="option-group">
                <div class="option-row">
                  <div class="option-label-col">
                    <span class="option-title" id="opt-blank-label">Blank placeholders</span>
                    <span class="option-desc">Adds a blank sheet to the B&amp;W file wherever a colour page belongs, so you can swap the colour pages in by hand.</span>
                    <span class="option-info">Works best for single-sided printing.</span>
                  </div>
                  <button
                    type="button"
                    class="switch"
                    id="opt-blank-switch"
                    role="switch"
                    aria-checked="false"
                    aria-labelledby="opt-blank-label"
                  ></button>
                </div>

                <div class="collapsible" id="opt-blank-wrap">
                  <div class="collapsible-inner">
                    <div class="subcontrols">
                      <div class="subcontrols-row">
                        <div class="stepper-field">
                          <label class="stepper-label" for="opt-price-blank">Blank page price</label>
                          <div class="stepper">
                            <button type="button" class="stepper-btn" data-step="blank:-1" aria-label="Decrease blank page price">-</button>
                            <span class="stepper-prefix" aria-hidden="true">₹</span>
                            <input
                              id="opt-price-blank"
                              class="stepper-input tabular"
                              type="number"
                              min="0"
                              step="1"
                              inputmode="decimal"
                            />
                            <button type="button" class="stepper-btn" data-step="blank:1" aria-label="Increase blank page price">+</button>
                          </div>
                        </div>

                        <label class="check-row">
                          <input type="checkbox" class="check-input" id="opt-blank-labels" />
                          <span>Label placeholders</span>
                        </label>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    this.toggleBtn = this.root.querySelector('#opt-toggle')!;
    this.mainCollapsible = this.root.querySelector('#opt-body-wrap')!;
    this.colourPriceInput = this.root.querySelector('#opt-price-colour')!;
    this.bwPriceInput = this.root.querySelector('#opt-price-bw')!;

    this.pageNumSwitch = this.root.querySelector('#opt-pnum-switch')!;
    this.pageNumCollapsible = this.root.querySelector('#opt-pnum-wrap')!;
    this.posButtons = [...this.root.querySelectorAll<HTMLButtonElement>('[data-pos]')];
    this.fmtButtons = [...this.root.querySelectorAll<HTMLButtonElement>('[data-fmt]')];
    this.startInput = this.root.querySelector('#opt-pnum-start')!;
    this.skipFirstCheck = this.root.querySelector('#opt-pnum-skip')!;
    this.cornerNumEl = this.root.querySelector('#opt-corner-num')!;

    this.placeholderSwitch = this.root.querySelector('#opt-blank-switch')!;
    this.placeholderCollapsible = this.root.querySelector('#opt-blank-wrap')!;
    this.blankPriceInput = this.root.querySelector('#opt-price-blank')!;
    this.labelPlaceholdersCheck = this.root.querySelector('#opt-blank-labels')!;

    this.bindEvents();
  }

  private bindEvents(): void {
    this.toggleBtn.addEventListener('click', () => this.callbacks.onToggleOpen());

    this.colourPriceInput.addEventListener('input', () => {
      const val = Number(this.colourPriceInput.value);
      if (Number.isFinite(val) && val >= 0) {
        this.callbacks.onUpdateOptions({ colourPrice: val });
      }
    });

    this.bwPriceInput.addEventListener('input', () => {
      const val = Number(this.bwPriceInput.value);
      if (Number.isFinite(val) && val >= 0) {
        this.callbacks.onUpdateOptions({ bwPrice: val });
      }
    });

    this.blankPriceInput.addEventListener('input', () => {
      if (this.blankPriceInput.value === '') {
        this.callbacks.onUpdateOptions({ blankPrice: null });
        return;
      }
      const val = Number(this.blankPriceInput.value);
      if (Number.isFinite(val) && val >= 0) {
        this.callbacks.onUpdateOptions({ blankPrice: val });
      }
    });

    this.startInput.addEventListener('input', () => {
      const val = Math.max(1, Math.floor(Number(this.startInput.value) || 1));
      this.callbacks.onUpdateOptions({ pageNumberStart: val });
    });

    this.root.querySelectorAll<HTMLButtonElement>('[data-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [field, deltaRaw] = (btn.dataset.step ?? '').split(':');
        const delta = Number(deltaRaw);
        if (field === 'colour') {
          const next = Math.max(0, (Number(this.colourPriceInput.value) || 0) + delta);
          this.callbacks.onUpdateOptions({ colourPrice: next });
        } else if (field === 'bw') {
          const next = Math.max(0, (Number(this.bwPriceInput.value) || 0) + delta);
          this.callbacks.onUpdateOptions({ bwPrice: next });
        } else if (field === 'blank') {
          const next = Math.max(0, (Number(this.blankPriceInput.value) || 0) + delta);
          this.callbacks.onUpdateOptions({ blankPrice: next });
        } else if (field === 'start') {
          const next = Math.max(1, (Number(this.startInput.value) || 1) + delta);
          this.callbacks.onUpdateOptions({ pageNumberStart: next });
        }
      });
    });

    this.pageNumSwitch.addEventListener('click', () => {
      const isChecked = this.pageNumSwitch.getAttribute('aria-checked') === 'true';
      this.callbacks.onUpdateOptions({ pageNumbersEnabled: !isChecked });
    });

    for (const btn of this.posButtons) {
      btn.addEventListener('click', () => {
        this.callbacks.onUpdateOptions({
          pageNumberPos: btn.dataset.pos as PageNumberPosition,
        });
      });
    }

    for (const btn of this.fmtButtons) {
      btn.addEventListener('click', () => {
        this.callbacks.onUpdateOptions({
          pageNumberFormat: btn.dataset.fmt as PageNumberFormat,
        });
      });
    }

    this.skipFirstCheck.addEventListener('change', () => {
      this.callbacks.onUpdateOptions({ pageNumberSkipFirst: this.skipFirstCheck.checked });
    });

    this.placeholderSwitch.addEventListener('click', () => {
      const isChecked = this.placeholderSwitch.getAttribute('aria-checked') === 'true';
      const next = !isChecked;
      this.callbacks.onUpdateOptions({ placeholdersEnabled: next });
      if (next) {
        this.callbacks.onPlaceholdersEnabled();
      }
    });

    this.labelPlaceholdersCheck.addEventListener('change', () => {
      this.callbacks.onUpdateOptions({ placeholderLabels: this.labelPlaceholdersCheck.checked });
    });
  }

  update(state: AppState): void {
    const { options, optionsOpen } = state;
    this.toggleBtn.setAttribute('aria-expanded', String(optionsOpen));
    this.mainCollapsible.classList.toggle('is-open', optionsOpen);

    if (document.activeElement !== this.colourPriceInput) {
      this.colourPriceInput.value = String(options.colourPrice);
    }
    if (document.activeElement !== this.bwPriceInput) {
      this.bwPriceInput.value = String(options.bwPrice);
    }

    this.pageNumSwitch.setAttribute('aria-checked', String(options.pageNumbersEnabled));
    this.pageNumCollapsible.classList.toggle('is-open', options.pageNumbersEnabled);

    for (const btn of this.posButtons) {
      btn.setAttribute('aria-pressed', String(btn.dataset.pos === options.pageNumberPos));
    }
    for (const btn of this.fmtButtons) {
      btn.setAttribute('aria-pressed', String(btn.dataset.fmt === options.pageNumberFormat));
    }
    if (document.activeElement !== this.startInput) {
      this.startInput.value = String(options.pageNumberStart);
    }
    this.skipFirstCheck.checked = options.pageNumberSkipFirst;

    const activeCount = Math.max(1, state.pages.filter((p) => !p.removed).length);
    const sampleNum = Math.min(options.pageNumberStart + 2, options.pageNumberStart + activeCount - 1);
    const sampleTotal = options.pageNumberStart + activeCount - 1;
    this.cornerNumEl.dataset.pos = options.pageNumberPos;
    this.cornerNumEl.textContent =
      options.pageNumberFormat === 'number-of-total'
        ? `${sampleNum} of ${sampleTotal}`
        : String(sampleNum);

    this.placeholderSwitch.setAttribute('aria-checked', String(options.placeholdersEnabled));
    this.placeholderCollapsible.classList.toggle('is-open', options.placeholdersEnabled);

    if (document.activeElement !== this.blankPriceInput) {
      this.blankPriceInput.value = String(options.blankPrice ?? options.bwPrice);
    }
    this.labelPlaceholdersCheck.checked = options.placeholderLabels;

    this.prevPlaceholdersEnabled = options.placeholdersEnabled;
    void this.prevPlaceholdersEnabled;
  }
}
