export const APP_NAME = 'Print Smart';

export const DEFAULT_COLOUR_PRICE = 10;
export const DEFAULT_BW_PRICE = 2;

export const STORAGE_KEYS = {
  theme: 'print-smart:theme',
  colourPrice: 'print-smart:price-colour',
  bwPrice: 'print-smart:price-bw',
  blankPrice: 'print-smart:price-blank',
} as const;

export const MAX_UNDO_STACK = 20;
export const THUMBNAIL_MAX_CONCURRENCY = 3;
export const THUMBNAIL_CACHE_LIMIT = 84;
export const A4_WIDTH_PT = 595.28;
export const A4_HEIGHT_PT = 841.89;
export const IMAGE_MARGIN_PT = 24;
