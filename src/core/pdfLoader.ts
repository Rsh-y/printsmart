import {
  GlobalWorkerOptions,
  getDocument,
  type PDFDocumentLoadingTask,
  type PDFDocumentProxy,
} from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { A4_HEIGHT_PT, A4_WIDTH_PT } from '../config';
import { LoadError, PageItem, PageMode, SourceFile } from '../types';
import { detectBitmapColour, detectColourFromRgba } from './colourDetect';

GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface LoadedPdfEntry {
  doc: PDFDocumentProxy;
  task: PDFDocumentLoadingTask;
}

const loadedPdfDocs = new Map<string, LoadedPdfEntry>();
const activeLoadingFileIds = new Set<string>();

let idCounter = 0;
function nextId(prefix: string): string {
  idCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${idCounter}`;
}

export function getPdfDocument(fileId: string): PDFDocumentProxy | undefined {
  return loadedPdfDocs.get(fileId)?.doc;
}

export function releasePdfDocument(fileId: string): void {
  const entry = loadedPdfDocs.get(fileId);
  if (entry) {
    loadedPdfDocs.delete(fileId);
    void entry.doc.cleanup().catch(() => undefined);
    void entry.task.destroy().catch(() => undefined);
  }
}

export function releaseAllPdfDocuments(): void {
  activeLoadingFileIds.clear();
  for (const fileId of [...loadedPdfDocs.keys()]) {
    releasePdfDocument(fileId);
  }
}

export function releaseUnusedPdfDocuments(liveFileIds: Set<string>): void {
  for (const fileId of [...loadedPdfDocs.keys()]) {
    if (!liveFileIds.has(fileId) && !activeLoadingFileIds.has(fileId)) {
      releasePdfDocument(fileId);
    }
  }
}

function yieldToMain(): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, 0));
}

function detectFileKind(file: File): 'pdf' | 'jpeg' | 'png' | 'webp' | 'unsupported' {
  const name = file.name.toLowerCase();
  const type = file.type.toLowerCase();

  if (type === 'application/pdf' || name.endsWith('.pdf')) return 'pdf';
  if (type === 'image/jpeg' || name.endsWith('.jpg') || name.endsWith('.jpeg')) return 'jpeg';
  if (type === 'image/png' || name.endsWith('.png')) return 'png';
  if (type === 'image/webp' || name.endsWith('.webp')) return 'webp';
  return 'unsupported';
}

async function decodeImageToCanvasPng(
  blob: Blob
): Promise<{ bytes: Uint8Array<ArrayBuffer>; width: number; height: number; mode: PageMode }> {
  const bitmap = await createImageBitmap(blob);
  try {
    const mode = detectBitmapColour(bitmap);
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    ctx.drawImage(bitmap, 0, 0);
    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Failed to encode image'))), 'image/png');
    });
    canvas.width = 0;
    canvas.height = 0;
    const buf = await pngBlob.arrayBuffer();
    return {
      bytes: new Uint8Array(buf),
      width: bitmap.width,
      height: bitmap.height,
      mode,
    };
  } finally {
    bitmap.close();
  }
}

async function loadImageFile(file: File, kind: 'jpeg' | 'png' | 'webp'): Promise<{ sourceFile: SourceFile; page: PageItem }> {
  let imageBytes: Uint8Array<ArrayBuffer>;
  let imageMime: 'image/png' | 'image/jpeg';
  let width: number;
  let height: number;
  let mode: PageMode;

  if (kind === 'webp') {
    const converted = await decodeImageToCanvasPng(file);
    imageBytes = converted.bytes;
    imageMime = 'image/png';
    width = converted.width;
    height = converted.height;
    mode = converted.mode;
  } else {
    const bitmap = await createImageBitmap(file);
    try {
      width = bitmap.width;
      height = bitmap.height;
      mode = detectBitmapColour(bitmap);
    } finally {
      bitmap.close();
    }
    imageBytes = new Uint8Array(await file.arrayBuffer());
    imageMime = kind === 'png' ? 'image/png' : 'image/jpeg';
  }

  const fileId = nextId('file');
  const sourceFile: SourceFile = {
    id: fileId,
    name: file.name || 'image',
    kind: 'image',
    pageCount: 1,
    imageBytes,
    imageMime,
    imageWidth: width,
    imageHeight: height,
  };

  const page: PageItem = {
    id: nextId('page'),
    fileId,
    sourcePageIndex: 0,
    widthPt: A4_WIDTH_PT,
    heightPt: A4_HEIGHT_PT,
    mode,
    removed: false,
  };

  return { sourceFile, page };
}

function classifyPdfError(fileName: string, err: unknown): LoadError {
  const name = err instanceof Error ? err.name : '';
  const msg = err instanceof Error ? err.message : String(err);

  if (name === 'PasswordException' || /password/i.test(msg)) {
    return {
      fileName,
      message: `${fileName} is password-protected.`,
      suggestion: 'Export this as a PDF first without a password.',
    };
  }
  if (err instanceof RangeError || /memory|out of memory|allocation/i.test(msg)) {
    return {
      fileName,
      message: `${fileName} ran out of browser memory.`,
      suggestion: 'Try closing other tabs or adding fewer files at once.',
    };
  }
  return {
    fileName,
    message: `Could not open ${fileName}.`,
    suggestion: 'The PDF appears corrupted. Try re-exporting it as a fresh PDF.',
  };
}

async function detectPdfPageMode(
  pageProxy: Awaited<ReturnType<PDFDocumentProxy['getPage']>>,
  baseWidth: number
): Promise<PageMode> {
  if (typeof document === 'undefined') return 'colour';
  const targetWidth = 280;
  const scale = Math.min(1, targetWidth / Math.max(1, baseWidth));
  const vp = pageProxy.getViewport({ scale });
  const w = Math.max(1, Math.round(vp.width));
  const h = Math.max(1, Math.round(vp.height));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
  if (!ctx) return 'colour';

  try {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    await pageProxy.render({ canvas, viewport: vp }).promise;
    const imgData = ctx.getImageData(0, 0, w, h);
    return detectColourFromRgba(imgData.data);
  } catch (err) {
    console.warn('Colour detection fallback for page:', err);
    return 'colour';
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

export interface LoadBatchResult {
  files: SourceFile[];
  pages: PageItem[];
  errors: LoadError[];
}

export async function loadInputFiles(
  rawFiles: File[],
  onProgress?: (completed: number, total: number, label: string) => void
): Promise<LoadBatchResult> {
  const resultFiles: SourceFile[] = [];
  const resultPages: PageItem[] = [];
  const errors: LoadError[] = [];

  for (let fileIdx = 0; fileIdx < rawFiles.length; fileIdx += 1) {
    const file = rawFiles[fileIdx];
    const kind = detectFileKind(file);

    if (kind === 'unsupported') {
      errors.push({
        fileName: file.name || 'Unsupported file',
        message: `${file.name || 'This file'} is not a supported PDF or image.`,
        suggestion: 'Export this as a PDF first.',
      });
      continue;
    }

    if (kind !== 'pdf') {
      onProgress?.(fileIdx, rawFiles.length, `Reading ${file.name}...`);
      try {
        const { sourceFile, page } = await loadImageFile(file, kind);
        resultFiles.push(sourceFile);
        resultPages.push(page);
      } catch {
        errors.push({
          fileName: file.name,
          message: `Could not read ${file.name}.`,
          suggestion: 'Try another JPG, PNG, WebP, or export it as a PDF.',
        });
      }
      continue;
    }

    onProgress?.(0, 1, `Opening ${file.name}...`);
    let pdfBytes: Uint8Array<ArrayBuffer>;
    try {
      pdfBytes = new Uint8Array(await file.arrayBuffer());
    } catch {
      errors.push({
        fileName: file.name,
        message: `${file.name} could not be read from disk.`,
        suggestion: 'Check file permissions or try adding it again.',
      });
      continue;
    }

    let loadingTask: PDFDocumentLoadingTask;
    let pdfDoc: PDFDocumentProxy;
    try {
      // Slice a copy so pdf.js worker buffer transfer never detaches pdfBytes needed by pdf-lib.
      loadingTask = getDocument({ data: pdfBytes.slice() });
      pdfDoc = await loadingTask.promise;
    } catch (err) {
      errors.push(classifyPdfError(file.name, err));
      continue;
    }

    const fileId = nextId('file');
    activeLoadingFileIds.add(fileId);
    loadedPdfDocs.set(fileId, { doc: pdfDoc, task: loadingTask });

    const numPages = pdfDoc.numPages;
    const pagesForFile: PageItem[] = [];

    try {
      for (let pageNum = 1; pageNum <= numPages; pageNum += 1) {
        const pageProxy = await pdfDoc.getPage(pageNum);
        const viewport = pageProxy.getViewport({ scale: 1 });
        const detectedMode = await detectPdfPageMode(pageProxy, viewport.width);
        pageProxy.cleanup();

        pagesForFile.push({
          id: nextId('page'),
          fileId,
          sourcePageIndex: pageNum - 1,
          widthPt: Math.max(72, viewport.width),
          heightPt: Math.max(72, viewport.height),
          mode: detectedMode,
          removed: false,
        });

        if (pageNum % 5 === 0 || pageNum === numPages) {
          onProgress?.(
            pageNum,
            numPages,
            `Scanning ${file.name} (${pageNum} / ${numPages} pages)`
          );
          await yieldToMain();
        }
      }

      resultFiles.push({
        id: fileId,
        name: file.name || 'document.pdf',
        kind: 'pdf',
        pageCount: numPages,
        pdfBytes,
      });
      resultPages.push(...pagesForFile);
    } catch (err) {
      releasePdfDocument(fileId);
      errors.push(classifyPdfError(file.name, err));
    } finally {
      activeLoadingFileIds.delete(fileId);
    }
  }

  return { files: resultFiles, pages: resultPages, errors };
}
