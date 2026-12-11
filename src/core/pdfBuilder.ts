import { PDFDocument, PDFImage, PDFPage, StandardFonts, rgb } from 'pdf-lib';
import { A4_HEIGHT_PT, A4_WIDTH_PT, IMAGE_MARGIN_PT } from '../config';
import { ActivePageView, OptionsState, SourceFile } from '../types';
import { getPdfDocument } from './pdfLoader';

export type ExportKind = 'colour' | 'bw' | 'combined';

function yieldToMain(): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, 0));
}

async function embedImageWithFallback(
  outDoc: PDFDocument,
  file: SourceFile
): Promise<PDFImage> {
  if (!file.imageBytes || !file.imageMime) {
    throw new Error(`Missing image data for ${file.name}`);
  }
  try {
    return file.imageMime === 'image/png'
      ? await outDoc.embedPng(file.imageBytes)
      : await outDoc.embedJpg(file.imageBytes);
  } catch {
    // Fallback via canvas re-encode if an uploaded PNG/JPG uses an edge-case encoding.
    const blob = new Blob([file.imageBytes], { type: file.imageMime });
    const bitmap = await createImageBitmap(blob);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable');
      ctx.drawImage(bitmap, 0, 0);
      const pngBlob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Image encode failed'))), 'image/png');
      });
      canvas.width = 0;
      canvas.height = 0;
      return await outDoc.embedPng(new Uint8Array(await pngBlob.arrayBuffer()));
    } finally {
      bitmap.close();
    }
  }
}

async function addGrayscalePage(
  outDoc: PDFDocument,
  view: ActivePageView,
  file: SourceFile
): Promise<PDFPage> {
  const canvas = document.createElement('canvas');
  const scale = 2.5;
  let width: number;
  let height: number;
  let renderPdfPage: Awaited<ReturnType<NonNullable<ReturnType<typeof getPdfDocument>>['getPage']>> | null = null;
  let bitmap: ImageBitmap | null = null;

  if (file.kind === 'pdf') {
    const doc = getPdfDocument(file.id);
    if (!doc) throw new Error(`Could not render ${file.name} for the combined PDF.`);
    renderPdfPage = await doc.getPage(view.page.sourcePageIndex + 1);
    const viewport = renderPdfPage.getViewport({ scale });
    width = Math.max(1, Math.round(viewport.width));
    height = Math.max(1, Math.round(viewport.height));
  } else {
    if (!file.imageBytes || !file.imageMime) throw new Error(`Missing image data for ${file.name}`);
    bitmap = await createImageBitmap(new Blob([file.imageBytes], { type: file.imageMime }));
    width = Math.max(1, Math.round(A4_WIDTH_PT * scale));
    height = Math.max(1, Math.round(A4_HEIGHT_PT * scale));
  }

  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Canvas 2D context unavailable while building the combined PDF.');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  try {
    if (renderPdfPage) {
      const viewport = renderPdfPage.getViewport({ scale });
      await renderPdfPage.render({ canvas, viewport }).promise;
    } else if (bitmap) {
      const margin = IMAGE_MARGIN_PT * scale;
      const availableWidth = width - margin * 2;
      const availableHeight = height - margin * 2;
      const fit = Math.min(availableWidth / bitmap.width, availableHeight / bitmap.height);
      const drawWidth = bitmap.width * fit;
      const drawHeight = bitmap.height * fit;
      ctx.drawImage(bitmap, (width - drawWidth) / 2, (height - drawHeight) / 2, drawWidth, drawHeight);
    }

    const pixels = ctx.getImageData(0, 0, width, height);
    for (let i = 0; i < pixels.data.length; i += 4) {
      const gray = Math.round(pixels.data[i] * 0.2126 + pixels.data[i + 1] * 0.7152 + pixels.data[i + 2] * 0.0722);
      pixels.data[i] = gray;
      pixels.data[i + 1] = gray;
      pixels.data[i + 2] = gray;
      pixels.data[i + 3] = 255;
    }
    ctx.putImageData(pixels, 0, 0);
    const jpeg = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Could not encode a grayscale page.')), 'image/jpeg', 0.92);
    });
    const embedded = await outDoc.embedJpg(new Uint8Array(await jpeg.arrayBuffer()));
    const outPage = outDoc.addPage([view.page.widthPt, view.page.heightPt]);
    outPage.drawImage(embedded, { x: 0, y: 0, width: view.page.widthPt, height: view.page.heightPt });
    return outPage;
  } finally {
    renderPdfPage?.cleanup();
    bitmap?.close();
    canvas.width = 0;
    canvas.height = 0;
  }
}

export async function buildOutputPdf(params: {
  kind: ExportKind;
  activePages: ActivePageView[];
  filesById: Map<string, SourceFile>;
  options: OptionsState;
  onProgress?: (fraction: number) => void;
}): Promise<Uint8Array<ArrayBuffer>> {
  const { kind, activePages, filesById, options, onProgress } = params;

  interface PlanItem {
    type: 'real' | 'blank';
    view: ActivePageView;
  }

  const plan: PlanItem[] = [];
  for (const view of activePages) {
    if (kind === 'combined') {
      plan.push({ type: 'real', view });
    } else if (kind === 'colour') {
      if (view.page.mode === 'colour') {
        plan.push({ type: 'real', view });
      }
    } else if (view.page.mode === 'bw') {
      plan.push({ type: 'real', view });
    } else if (options.placeholdersEnabled) {
      plan.push({ type: 'blank', view });
    }
  }

  const outDoc = await PDFDocument.create();
  const font =
    options.pageNumbersEnabled || (kind === 'bw' && options.placeholdersEnabled && options.placeholderLabels)
      ? await outDoc.embedFont(StandardFonts.Helvetica)
      : null;

  const sourcePdfCache = new Map<string, PDFDocument>();
  const embeddedImgCache = new Map<string, PDFImage>();

  const totalSteps = Math.max(1, plan.length);
  const totalDisplayNumber = options.pageNumberStart + activePages.length - 1;

  for (let i = 0; i < plan.length; i += 1) {
    const item = plan[i];
    const { page, activeNumber } = item.view;

    if (item.type === 'blank') {
      const blankPage = outDoc.addPage([page.widthPt, page.heightPt]);
      if (options.placeholderLabels && font) {
        const label = `Colour page ${activeNumber} goes here`;
        blankPage.drawText(label, {
          x: 24,
          y: 18,
          size: 9,
          font,
          color: rgb(0.45, 0.45, 0.48),
        });
      }
    } else {
      const file = filesById.get(page.fileId);
      if (!file) throw new Error('Missing source file in memory.');

      let outPage: PDFPage;

      if (kind === 'combined' && page.mode === 'bw') {
        outPage = await addGrayscalePage(outDoc, item.view, file);
      } else if (file.kind === 'image') {
        let embedded = embeddedImgCache.get(file.id);
        if (!embedded) {
          embedded = await embedImageWithFallback(outDoc, file);
          embeddedImgCache.set(file.id, embedded);
        }
        outPage = outDoc.addPage([A4_WIDTH_PT, A4_HEIGHT_PT]);
        const availW = A4_WIDTH_PT - IMAGE_MARGIN_PT * 2;
        const availH = A4_HEIGHT_PT - IMAGE_MARGIN_PT * 2;
        const scale = Math.min(availW / embedded.width, availH / embedded.height);
        const drawW = embedded.width * scale;
        const drawH = embedded.height * scale;
        outPage.drawImage(embedded, {
          x: (A4_WIDTH_PT - drawW) / 2,
          y: (A4_HEIGHT_PT - drawH) / 2,
          width: drawW,
          height: drawH,
        });
      } else {
        let srcDoc = sourcePdfCache.get(file.id);
        if (!srcDoc) {
          if (!file.pdfBytes) throw new Error(`Missing PDF data for ${file.name}`);
          srcDoc = await PDFDocument.load(file.pdfBytes, { ignoreEncryption: true });
          sourcePdfCache.set(file.id, srcDoc);
        }
        const [copied] = await outDoc.copyPages(srcDoc, [page.sourcePageIndex]);
        outPage = outDoc.addPage(copied);
      }

      if (options.pageNumbersEnabled && font) {
        const isFirstActivePage = activeNumber === 1;
        if (!(options.pageNumberSkipFirst && isFirstActivePage)) {
          const displayNum = options.pageNumberStart + (activeNumber - 1);
          const text =
            options.pageNumberFormat === 'number-of-total'
              ? `${displayNum} of ${totalDisplayNumber}`
              : String(displayNum);

          const fontSize = 9.5;
          const textWidth = font.widthOfTextAtSize(text, fontSize);
          const box = outPage.getCropBox();
          const marginX = 24;
          let x = box.x + (box.width - textWidth) / 2;
          if (options.pageNumberPos === 'left') {
            x = box.x + marginX;
          } else if (options.pageNumberPos === 'right') {
            x = box.x + box.width - marginX - textWidth;
          }
          const y = box.y + 16;

          outPage.drawText(text, {
            x,
            y,
            size: fontSize,
            font,
            color: rgb(0.28, 0.28, 0.31),
          });
        }
      }
    }

    onProgress?.((i + 1) / (totalSteps + 1));
    if (i % 5 === 4) {
      await yieldToMain();
    }
  }

  const bytes = await outDoc.save();
  onProgress?.(1);
  return new Uint8Array(bytes);
}
