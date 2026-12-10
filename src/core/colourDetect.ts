import { PageMode } from '../types';

const VIVID_CHROMA_THRESHOLD = 34;
const MODERATE_CHROMA_THRESHOLD = 22;
const MIN_VIVID_PIXELS = 20;

export function detectColourFromRgba(data: Uint8ClampedArray): PageMode {
  const totalPixels = data.length / 4;
  if (totalPixels === 0) return 'bw';

  let vividPixels = 0;
  let moderatePixels = 0;

  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a < 32) continue;

    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const max = r > g ? (r > b ? r : b) : g > b ? g : b;
    const min = r < g ? (r < b ? r : b) : g < b ? g : b;
    const chroma = max - min;

    // Very dark near-black / slate text (e.g. #1E293B) prints cleanly as B&W unless strongly saturated.
    if (max < 70 && chroma < 36) continue;

    if (chroma >= VIVID_CHROMA_THRESHOLD) {
      vividPixels += 1;
      if (vividPixels >= MIN_VIVID_PIXELS) return 'colour';
    } else if (chroma >= MODERATE_CHROMA_THRESHOLD && max >= 75) {
      moderatePixels += 1;
    }
  }

  return moderatePixels >= Math.max(80, totalPixels * 0.0012) ? 'colour' : 'bw';
}

export function detectBitmapColour(bitmap: ImageBitmap): PageMode {
  const maxWidth = 280;
  const scale = Math.min(1, maxWidth / Math.max(1, bitmap.width));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
  if (!ctx) return 'colour';

  try {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bitmap, 0, 0, w, h);
    const imgData = ctx.getImageData(0, 0, w, h);
    return detectColourFromRgba(imgData.data);
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}
