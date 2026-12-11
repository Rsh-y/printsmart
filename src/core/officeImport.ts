import { renderAsync as renderDocxAsync } from 'docx-preview';
import { renderToHtml, BASE_CSS } from '@meshesha/pptxjs';
import { unzipSync } from 'fflate';
import { PDFDocument } from 'pdf-lib';

type OfficeKind = 'docx' | 'pptx' | 'xlsx';

const PX_TO_PT = 72 / 96;
type OfficeProgress = (fraction: number, label: string) => void;

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException('File processing was cancelled.', 'AbortError');
}

function yieldToBrowser(): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, 0));
}

function formatRemaining(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 1) return 'less than a second';
  if (seconds < 60) return `about ${Math.ceil(seconds)} sec`;
  const minutes = Math.ceil(seconds / 60);
  return `about ${minutes} min`;
}

function makeRenderStage(className = ''): HTMLDivElement {
  const stage = document.createElement('div');
  stage.className = className;
  stage.style.cssText = 'position:fixed;left:-100000px;top:0;z-index:-1;background:#fff;color:#000;pointer-events:none;';
  document.body.append(stage);
  return stage;
}

function parseXml(bytes: Uint8Array): XMLDocument {
  const xml = new DOMParser().parseFromString(new TextDecoder().decode(bytes), 'application/xml');
  if (xml.querySelector('parsererror')) throw new Error('The workbook contains invalid XML.');
  return xml;
}

function attr(element: Element, name: string): string | null {
  return element.getAttribute(name) ?? element.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', name);
}

function normalizeZipTarget(target: string): string {
  const parts: string[] = [];
  for (const part of target.replace(/^\//, '').split('/')) {
    if (part === '..') parts.pop();
    else if (part !== '.' && part !== '') parts.push(part);
  }
  return parts.join('/');
}

function columnIndex(reference: string): number {
  const letters = reference.match(/^[A-Z]+/i)?.[0]?.toUpperCase() ?? 'A';
  let value = 0;
  for (const letter of letters) value = value * 26 + letter.charCodeAt(0) - 64;
  return value - 1;
}

function columnName(index: number): string {
  let n = index + 1;
  let out = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

function cellText(cell: Element, sharedStrings: string[]): string {
  const type = cell.getAttribute('t');
  const value = cell.querySelector(':scope > v')?.textContent ?? '';
  if (type === 's') return sharedStrings[Number(value)] ?? '';
  if (type === 'inlineStr') return Array.from(cell.getElementsByTagNameNS('*', 't')).map((node) => node.textContent ?? '').join('');
  if (type === 'b') return value === '1' ? 'TRUE' : 'FALSE';
  if (type === 'e') return `#${value}`;
  return value;
}

async function readWorkbookPages(fileBytes: Uint8Array, onProgress?: OfficeProgress, signal?: AbortSignal): Promise<HTMLElement[]> {
  throwIfAborted(signal);
  const entries = unzipSync(fileBytes);
  throwIfAborted(signal);
  const workbookBytes = entries['xl/workbook.xml'];
  const relsBytes = entries['xl/_rels/workbook.xml.rels'];
  if (!workbookBytes || !relsBytes) throw new Error('This file is not a readable XLSX workbook.');

  const workbook = parseXml(workbookBytes);
  const rels = parseXml(relsBytes);
  const relTargets = new Map<string, string>();
  for (const rel of Array.from(rels.getElementsByTagNameNS('*', 'Relationship'))) {
    const id = rel.getAttribute('Id');
    const target = rel.getAttribute('Target');
    if (id && target) relTargets.set(id, normalizeZipTarget(target.startsWith('/') ? target : `xl/${target}`));
  }

  const sharedStrings = entries['xl/sharedStrings.xml']
    ? Array.from(parseXml(entries['xl/sharedStrings.xml']).getElementsByTagNameNS('*', 'si')).map((item) =>
        Array.from(item.getElementsByTagNameNS('*', 't')).map((node) => node.textContent ?? '').join('')
      )
    : [];

  const pages: HTMLDivElement[] = [];
  const sheets = Array.from(workbook.getElementsByTagNameNS('*', 'sheet'));
  for (let sheetIndex = 0; sheetIndex < sheets.length; sheetIndex += 1) {
    throwIfAborted(signal);
    const sheet = sheets[sheetIndex];
    const sheetName = sheet.getAttribute('name') || 'Sheet';
    const relationshipId = attr(sheet, 'id');
    const target = relationshipId ? relTargets.get(relationshipId) : undefined;
    const sheetBytes = target ? entries[target] : undefined;
    if (!sheetBytes) continue;

    const sheetXml = parseXml(sheetBytes);
    const rows = new Map<number, Map<number, string>>();
    let maxRow = -1;
    let maxCol = -1;
    for (const row of Array.from(sheetXml.getElementsByTagNameNS('*', 'row'))) {
      if (signal?.aborted) throw new DOMException('File processing was cancelled.', 'AbortError');
      const rowNumber = Number(row.getAttribute('r')) - 1;
      if (!Number.isFinite(rowNumber) || rowNumber < 0) continue;
      const cells = new Map<number, string>();
      for (const cell of Array.from(row.getElementsByTagNameNS('*', 'c'))) {
        const ref = cell.getAttribute('r') ?? '';
        const col = columnIndex(ref);
        cells.set(col, cellText(cell, sharedStrings));
        maxCol = Math.max(maxCol, col);
      }
      if (cells.size) {
        rows.set(rowNumber, cells);
        maxRow = Math.max(maxRow, rowNumber);
      }
    }
    if (maxRow < 0 || maxCol < 0) continue;

    const rowChunkSize = 32;
    const colChunkSize = 8;
    for (let colStart = 0; colStart <= maxCol; colStart += colChunkSize) {
      const colEnd = Math.min(maxCol, colStart + colChunkSize - 1);
      for (let rowStart = 0; rowStart <= maxRow; rowStart += rowChunkSize) {
        throwIfAborted(signal);
        const rowEnd = Math.min(maxRow, rowStart + rowChunkSize - 1);
        const page = document.createElement('div');
        page.className = 'xlsx-page';
        page.style.cssText = 'box-sizing:border-box;width:794px;height:1123px;padding:46px 42px;background:#fff;color:#111;font:12px Arial,sans-serif;overflow:hidden;';
        const title = document.createElement('div');
        title.textContent = `${sheetName} · rows ${rowStart + 1}–${rowEnd + 1} · columns ${columnName(colStart)}–${columnName(colEnd)}`;
        title.style.cssText = 'font-size:16px;font-weight:700;margin:0 0 18px;';
        page.append(title);

        const table = document.createElement('table');
        table.style.cssText = 'width:100%;border-collapse:collapse;table-layout:fixed;font-size:10px;';
        for (let r = rowStart; r <= rowEnd; r += 1) {
          const tr = document.createElement('tr');
          const rowHead = document.createElement('th');
          rowHead.textContent = String(r + 1);
          rowHead.style.cssText = 'width:32px;background:#f0f0f0;color:#555;';
          tr.append(rowHead);
          for (let c = colStart; c <= colEnd; c += 1) {
            const td = document.createElement('td');
            td.textContent = rows.get(r)?.get(c) ?? '';
            td.style.cssText = 'height:25px;max-height:25px;padding:3px 5px;border:1px solid #c9c9c9;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;';
            tr.append(td);
          }
          table.append(tr);
        }
        page.append(table);
        pages.push(page);
        if (pages.length % 8 === 0) {
          onProgress?.(0.1 + ((sheetIndex + 1) / Math.max(1, sheets.length)) * 0.15, `Preparing spreadsheet pages · ${pages.length} pages so far…`);
          await yieldToBrowser();
        }
      }
    }
    onProgress?.(0.1 + ((sheetIndex + 1) / Math.max(1, sheets.length)) * 0.15, `Reading sheet ${sheetIndex + 1} of ${sheets.length}…`);
    await yieldToBrowser();
  }
  if (!pages.length) throw new Error('No printable cells were found in this workbook.');
  return pages;
}

async function renderElementsToPdf(
  elements: HTMLElement[],
  onProgress?: OfficeProgress,
  startFraction = 0,
  fractionSpan = 0.9,
  estimateStartedAt = performance.now(),
  signal?: AbortSignal
): Promise<Uint8Array<ArrayBuffer>> {
  throwIfAborted(signal);
  if (!elements.length) throw new Error('The document has no printable pages.');
  const [{ default: html2canvas }, pdfDoc] = await Promise.all([import('html2canvas'), PDFDocument.create()]);
  await document.fonts?.ready;
  for (let i = 0; i < elements.length; i += 1) {
    throwIfAborted(signal);
    const element = elements[i];
    const rect = element.getBoundingClientRect();
    const width = Math.max(element.scrollWidth, rect.width);
    const height = Math.max(element.scrollHeight, rect.height);
    if (width < 1 || height < 1) continue;
    const scale = Math.min(1.5, 4096 / Math.max(width, height));
    const canvas = await html2canvas(element, { scale, backgroundColor: '#ffffff', useCORS: true, logging: false, windowWidth: Math.ceil(width), windowHeight: Math.ceil(height), scrollX: 0, scrollY: 0 });
    throwIfAborted(signal);
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((value) => value ? resolve(value) : reject(new Error('Could not encode the rendered page.')), 'image/jpeg', 0.9);
    });
    const jpgBytes = new Uint8Array(await blob.arrayBuffer());
    const image = await pdfDoc.embedJpg(jpgBytes);
    const page = pdfDoc.addPage([width * PX_TO_PT, height * PX_TO_PT]);
    page.drawImage(image, { x: 0, y: 0, width: width * PX_TO_PT, height: height * PX_TO_PT });
    canvas.width = 0;
    canvas.height = 0;
    element.replaceChildren();
    element.remove();
    const rendered = i + 1;
    const remaining = (performance.now() - estimateStartedAt) / 1000 / rendered * (elements.length - rendered);
    const eta = rendered < elements.length ? ` · ${formatRemaining(remaining)} remaining` : '';
    onProgress?.(startFraction + (rendered / elements.length) * fractionSpan, `Rendering page ${rendered} of ${elements.length}${eta}…`);
    await yieldToBrowser();
  }
  onProgress?.(0.96, `Saving PDF · ${elements.length} pages prepared…`);
  const bytes = await pdfDoc.save();
  onProgress?.(1, `Finished ${elements.length} preview pages.`);
  return Uint8Array.from(bytes);
}

async function docxToPdf(file: File, onProgress?: OfficeProgress, signal?: AbortSignal): Promise<Uint8Array<ArrayBuffer>> {
  const stage = makeRenderStage();
  stage.innerHTML = '<style>.docx-wrapper{background:#fff!important;padding:0!important;display:flex;flex-direction:column;align-items:flex-start!important}.docx-wrapper>.docx{margin:0!important;box-shadow:none!important}</style>';
  try {
    throwIfAborted(signal);
    await renderDocxAsync(await file.arrayBuffer(), stage, stage, {
      className: 'docx', inWrapper: true, breakPages: true, ignoreLastRenderedPageBreak: false,
      renderHeaders: true, renderFooters: true, renderFootnotes: true, renderEndnotes: true,
    });
    throwIfAborted(signal);
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    const pages = Array.from(stage.querySelectorAll<HTMLElement>('.docx-wrapper > .docx, section.docx, .docx-wrapper section'));
    if (!pages.length) throw new Error('No pages could be rendered from this Word document.');
    return await renderElementsToPdf(pages, onProgress, 0, 0.9, performance.now(), signal);
  } finally {
    stage.remove();
  }
}

async function pptxToPdf(file: File, onProgress?: OfficeProgress, signal?: AbortSignal): Promise<Uint8Array<ArrayBuffer>> {
  const stage = makeRenderStage('pptxjs');
  try {
    throwIfAborted(signal);
    const presentation = await renderToHtml(await file.arrayBuffer(), { skipHiddenSlides: true });
    throwIfAborted(signal);
    const style = document.createElement('style');
    style.textContent = `${BASE_CSS}\n${presentation.css}`;
    stage.append(style);
    const slides: HTMLElement[] = [];
    for (const slide of presentation.slides) {
      if (slide.error) throw new Error(`Slide ${slide.number} could not be rendered: ${slide.error.message}`);
      const wrapper = document.createElement('div');
      wrapper.style.cssText = `width:${presentation.width}px;height:${presentation.height}px;background:#fff;overflow:hidden;`;
      const template = document.createElement('template');
      template.innerHTML = slide.html;
      wrapper.append(template.content);
      stage.append(wrapper);
      const slideElement = wrapper.querySelector<HTMLElement>('.slide');
      if (slideElement) slides.push(slideElement);
    }
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    if (!slides.length) throw new Error('No slides could be rendered from this presentation.');
    return await renderElementsToPdf(slides, onProgress, 0, 0.9, performance.now(), signal);
  } finally {
    stage.remove();
  }
}

async function xlsxToPdf(file: File, onProgress?: OfficeProgress, signal?: AbortSignal): Promise<Uint8Array<ArrayBuffer>> {
  const stage = makeRenderStage();
  const startedAt = performance.now();
  try {
    throwIfAborted(signal);
    onProgress?.(0.02, 'Reading workbook package · large files may take longer…');
    const pages = await readWorkbookPages(new Uint8Array(await file.arrayBuffer()), onProgress, signal);
    throwIfAborted(signal);
    stage.append(...pages);
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    return await renderElementsToPdf(pages, onProgress, 0.25, 0.65, startedAt, signal);
  } finally {
    stage.remove();
  }
}

export async function convertOfficeFileToPdf(file: File, kind: OfficeKind, onProgress?: OfficeProgress, signal?: AbortSignal): Promise<Uint8Array<ArrayBuffer>> {
  if (kind === 'docx') return docxToPdf(file, onProgress, signal);
  if (kind === 'pptx') return pptxToPdf(file, onProgress, signal);
  return xlsxToPdf(file, onProgress, signal);
}
