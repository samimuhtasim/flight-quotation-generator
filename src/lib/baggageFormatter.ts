import type { BaggageAllowance, BaggageItem } from '../types/quotation';

export function isBaggageItemEmpty(item: BaggageItem): boolean {
  return item.weightKg === null && item.pieces === null;
}

export function isAllowanceEmpty(allowance: BaggageAllowance): boolean {
  return isBaggageItemEmpty(allowance.cabin) && isBaggageItemEmpty(allowance.checked);
}

/**
 * Piece based and weight based allowances stay distinct:
 * 1 piece of 7Kg is "1 Pc x 7Kg", 2 pieces of 23Kg is "2 x 23Kg",
 * a plain weight is "25Kg" and plain pieces are "2 Pieces".
 */
export function formatBaggageItem(item: BaggageItem): string {
  const { weightKg, pieces, perPassenger } = item;
  let text = '';
  if (pieces !== null && weightKg !== null) {
    text = pieces === 1 ? `1 Pc x ${weightKg}Kg` : `${pieces} x ${weightKg}Kg`;
  } else if (weightKg !== null) {
    text = `${weightKg}Kg`;
  } else if (pieces !== null) {
    text = `${pieces} ${pieces === 1 ? 'Piece' : 'Pieces'}`;
  }
  return text && perPassenger ? `${text} per passenger` : text;
}

export function baggageLines(allowance: BaggageAllowance, checkedFirst: boolean): string[] {
  const cabin = formatBaggageItem(allowance.cabin);
  const checked = formatBaggageItem(allowance.checked);
  const lines = [
    cabin && `* Cabin baggage: ${cabin}.`,
    checked && `* Checked baggage: ${checked}.`,
  ].filter(Boolean) as string[];
  return checkedFirst ? lines.reverse() : lines;
}

export function sameAllowance(a: BaggageAllowance, b: BaggageAllowance): boolean {
  return formatBaggageItem(a.cabin) === formatBaggageItem(b.cabin)
    && formatBaggageItem(a.checked) === formatBaggageItem(b.checked);
}