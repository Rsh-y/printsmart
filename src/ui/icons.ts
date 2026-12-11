export type IconName =
  | 'upload'
  | 'plus'
  | 'check'
  | 'close'
  | 'trash'
  | 'expand'
  | 'sun'
  | 'moon'
  | 'chevron-left'
  | 'chevron-right'
  | 'chevron-down'
  | 'undo'
  | 'download'
  | 'share'
  | 'printer'
  | 'file'
  | 'sliders'
  | 'info'
  | 'warning'
  | 'lock'
  | 'receipt'
  | 'move';

const ICON_PATHS: Record<IconName, string> = {
  upload:
    '<path d="M10 13V3.5"/><path d="M6.25 7.25 10 3.5l3.75 3.75"/><path d="M3.5 13.5v1.75A1.75 1.75 0 0 0 5.25 17h9.5a1.75 1.75 0 0 0 1.75-1.75V13.5"/>',
  plus: '<path d="M10 4.25v11.5"/><path d="M4.25 10h11.5"/>',
  check: '<path d="m4.5 10.5 3.5 3.5 7.5-7.5"/>',
  close: '<path d="m5.5 5.5 9 9"/><path d="m14.5 5.5-9 9"/>',
  trash:
    '<path d="M3.75 5.5h12.5"/><path d="M7.5 5.5V4a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v1.5"/><path d="M5.5 5.5 6.25 16a1.5 1.5 0 0 0 1.5 1.4h4.5a1.5 1.5 0 0 0 1.5-1.4l.75-10.5"/><path d="M8.5 8.75v5"/><path d="M11.5 8.75v5"/>',
  expand:
    '<path d="M12.25 3.75h4v4"/><path d="m16.25 3.75-4.75 4.75"/><path d="M7.75 16.25h-4v-4"/><path d="m3.75 16.25 4.75-4.75"/>',
  sun: '<circle cx="10" cy="10" r="3.25"/><path d="M10 2.5v1.5"/><path d="M10 16v1.5"/><path d="M4.7 4.7l1.05 1.05"/><path d="M14.25 14.25l1.05 1.05"/><path d="M2.5 10H4"/><path d="M16 10h1.5"/><path d="M4.7 15.3l1.05-1.05"/><path d="M14.25 5.75l1.05-1.05"/>',
  moon: '<path d="M16.25 11.75A6.25 6.25 0 0 1 8.25 3.75a6.5 6.5 0 1 0 8 8Z"/>',
  'chevron-left': '<path d="M12.25 5 7.25 10l5 5"/>',
  'chevron-right': '<path d="M7.75 5 12.75 10l-5 5"/>',
  'chevron-down': '<path d="M5 7.75 10 12.75l5-5"/>',
  undo: '<path d="M4.25 7.5H12a4.25 4.25 0 1 1 0 8.5H8.5"/><path d="M7.25 4.5 4.25 7.5l3 3"/>',
  download:
    '<path d="M10 3.5v9"/><path d="m6.25 9.25 3.75 3.75 3.75-3.75"/><path d="M3.5 14.5v1.25A1.25 1.25 0 0 0 4.75 17h10.5a1.25 1.25 0 0 0 1.25-1.25V14.5"/>',
  share:
    '<circle cx="15" cy="4.5" r="2"/><circle cx="5" cy="10" r="2"/><circle cx="15" cy="15.5" r="2"/><path d="m6.8 9 6.4-3.5M6.8 11l6.4 3.5"/>',
  printer:
    '<path d="M5.75 6.5V3.5h8.5v3"/><path d="M5.75 14H4.25A1.5 1.5 0 0 1 2.75 12.5V8.75A1.75 1.75 0 0 1 4.5 7h11a1.75 1.75 0 0 1 1.75 1.75v3.75A1.5 1.5 0 0 1 15.75 14h-1.5"/><rect x="5.75" y="11.5" width="8.5" height="5" rx="0.75"/>',
  file: '<path d="M5.25 3.25h6l3.5 3.5v9.75a1 1 0 0 1-1 1h-8.5a1 1 0 0 1-1-1V4.25a1 1 0 0 1 1-1Z"/><path d="M11.25 3.25v3.5h3.5"/>',
  sliders:
    '<path d="M3.5 6h13"/><path d="M3.5 14h13"/><circle cx="7.25" cy="6" r="1.75" fill="var(--surface, #131315)"/><circle cx="12.75" cy="14" r="1.75" fill="var(--surface, #131315)"/>',
  info: '<circle cx="10" cy="10" r="6.75"/><path d="M10 9.5v4"/><circle cx="10" cy="6.75" r="0.6" fill="currentColor" stroke="none"/>',
  warning: '<path d="M8.95 3.9a1.2 1.2 0 0 1 2.1 0l6.3 11.25a1.2 1.2 0 0 1-1.05 1.8H3.7a1.2 1.2 0 0 1-1.05-1.8L8.95 3.9Z"/><path d="M10 7.25v4.25"/><circle cx="10" cy="14.25" r="0.55" fill="currentColor" stroke="none"/>',
  lock: '<rect x="4.5" y="9" width="11" height="7.5" rx="1.75"/><path d="M6.75 9V6.75a3.25 3.25 0 0 1 6.5 0V9"/>',
  receipt:
    '<path d="M4.75 3.25h10.5v13.5l-1.75-1.25-1.75 1.25L10 15.5l-1.75 1.25-1.75-1.25-1.75 1.25V3.25Z"/><path d="M7.5 7.25h5"/><path d="M7.5 10.5h3.5"/>',
  move: '<path d="M10 2.5v15"/><path d="m7 5.5 3-3 3 3"/><path d="m7 14.5 3 3 3-3"/><path d="M2.5 10h15"/><path d="m5.5 7-3 3 3 3"/><path d="m14.5 7 3 3-3 3"/>',
};

export function iconSvg(name: IconName, className = ''): string {
  const cls = className ? `icon ${className}` : 'icon';
  return `<svg class="${cls}" viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON_PATHS[name]}</svg>`;
}

export function createIconElement(name: IconName, className = ''): SVGSVGElement {
  const template = document.createElement('template');
  template.innerHTML = iconSvg(name, className);
  return template.content.firstElementChild as SVGSVGElement;
}

export function monogramSvg(): string {
  return `<svg class="brand-mark" viewBox="0 0 24 24" width="22" height="22" fill="none" aria-hidden="true">
    <rect x="4.25" y="3.25" width="11" height="14" rx="2.25" stroke="currentColor" stroke-opacity="0.48" stroke-width="1.5"/>
    <rect x="8.75" y="6.75" width="11" height="14" rx="2.25" fill="var(--bg)" stroke="currentColor" stroke-width="1.5"/>
    <circle cx="15.75" cy="11" r="1.75" fill="var(--accent)"/>
  </svg>`;
}
