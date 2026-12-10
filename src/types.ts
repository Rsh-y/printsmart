export type ThemeMode = 'dark' | 'light';

export type PageMode = 'colour' | 'bw';

export type PageNumberPosition = 'left' | 'center' | 'right';
export type PageNumberFormat = 'number' | 'number-of-total';

export type SourceFileKind = 'pdf' | 'image';

export interface SourceFile {
  id: string;
  name: string;
  kind: SourceFileKind;
  pageCount: number;
  pdfBytes?: Uint8Array<ArrayBuffer>;
  imageBytes?: Uint8Array<ArrayBuffer>;
  imageMime?: 'image/png' | 'image/jpeg';
  imageWidth?: number;
  imageHeight?: number;
}

export interface PageItem {
  id: string;
  fileId: string;
  /** 0-based page index inside the source PDF, or 0 for image files. */
  sourcePageIndex: number;
  widthPt: number;
  heightPt: number;
  mode: PageMode;
  removed: boolean;
}

export interface OptionsState {
  colourPrice: number;
  bwPrice: number;
  blankPrice: number | null;
  pageNumbersEnabled: boolean;
  pageNumberPos: PageNumberPosition;
  pageNumberFormat: PageNumberFormat;
  pageNumberStart: number;
  pageNumberSkipFirst: boolean;
  placeholdersEnabled: boolean;
  placeholderLabels: boolean;
}

export interface UndoEntry {
  label: string;
  files: SourceFile[];
  pages: PageItem[];
  selectedIds: string[];
}

export interface LoadError {
  fileName: string;
  message: string;
  suggestion: string;
}

export interface LoadProgress {
  active: boolean;
  label: string;
  completed: number;
  total: number;
}

export interface AppState {
  theme: ThemeMode;
  files: SourceFile[];
  pages: PageItem[];
  selectedIds: Set<string>;
  lastAnchorId: string | null;
  touchSelectMode: boolean;
  undoStack: UndoEntry[];
  optionsOpen: boolean;
  options: OptionsState;
  savingsOpen: boolean;
  loadProgress: LoadProgress;
  inlineError: LoadError | null;
}

export interface ActivePageView {
  page: PageItem;
  /** 1-based position among all non-removed pages. */
  activeNumber: number;
}

export interface SavingsBreakdown {
  totalActive: number;
  colourCount: number;
  bwCount: number;
  placeholderCount: number;
  colourPrice: number;
  bwPrice: number;
  effectiveBlankPrice: number;
  allColourCost: number;
  colourCost: number;
  bwCost: number;
  placeholderCost: number;
  splitCost: number;
  saved: number;
  percentSaved: number;
}
