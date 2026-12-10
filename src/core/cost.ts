import { OptionsState, PageItem, SavingsBreakdown } from '../types';

export function calculateSavings(pages: PageItem[], options: OptionsState): SavingsBreakdown {
  let colourCount = 0;
  let bwCount = 0;

  for (const page of pages) {
    if (page.removed) continue;
    if (page.mode === 'colour') colourCount += 1;
    else bwCount += 1;
  }

  const totalActive = colourCount + bwCount;
  const placeholderCount = options.placeholdersEnabled ? colourCount : 0;
  const effectiveBlankPrice = options.placeholdersEnabled
    ? (options.blankPrice ?? options.bwPrice)
    : 0;

  const allColourCost = roundMoney(totalActive * options.colourPrice);
  const colourCost = roundMoney(colourCount * options.colourPrice);
  const bwCost = roundMoney(bwCount * options.bwPrice);
  const placeholderCost = roundMoney(placeholderCount * effectiveBlankPrice);
  const splitCost = roundMoney(colourCost + bwCost + placeholderCost);
  const saved = roundMoney(allColourCost - splitCost);
  const percentSaved =
    allColourCost > 0 && saved > 0 ? Math.round((saved / allColourCost) * 100) : 0;

  return {
    totalActive,
    colourCount,
    bwCount,
    placeholderCount,
    colourPrice: options.colourPrice,
    bwPrice: options.bwPrice,
    effectiveBlankPrice,
    allColourCost,
    colourCost,
    bwCost,
    placeholderCost,
    splitCost,
    saved,
    percentSaved,
  };
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

export function formatRupees(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  const hasFraction = Math.abs(safe - Math.round(safe)) > 0.001;
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(Math.abs(safe));
  return `${safe < 0 ? '-' : ''}₹${formatted}`;
}

export function formatPageRanges(numbers: number[]): string {
  if (numbers.length === 0) return '';
  const sorted = [...numbers].sort((a, b) => a - b);
  const parts: string[] = [];
  let start = sorted[0];
  let end = sorted[0];

  for (let i = 1; i < sorted.length; i += 1) {
    const n = sorted[i];
    if (n === end + 1) {
      end = n;
    } else {
      parts.push(start === end ? String(start) : `${start}-${end}`);
      start = n;
      end = n;
    }
  }
  parts.push(start === end ? String(start) : `${start}-${end}`);
  return parts.join(', ');
}
