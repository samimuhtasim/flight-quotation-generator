import type { BaggageAllowance, BaggageItem } from '../types/quotation';

export function isBaggageItemEmpty(item: BaggageItem): boolean {
  return item.weightKg === null && item.pieces === null;
}

export function isAllowanceEmpty(allowance: BaggageAllowance): boolean {
  return isBaggageItemEmpty(allowance.cabin) && isBaggageItemEmpty(allowance.checked);
}

/** Under the piece concept a checked piece weighs 23Kg unless the airline says otherwise. */
export const STANDARD_PIECE_KG = 23;
/** No single checked piece may weigh more than this. */
export const MAX_PIECE_KG = 30;

/** Checked baggage is counted in pieces or given as a weight. Older drafts have no concept: pieces decide. */
export const checkedConcept = (item: BaggageItem): 'piece' | 'weight' => item.concept ?? (item.pieces !== null ? 'piece' : 'weight');

/**
 * Cabin baggage: 1 piece of 7Kg is "1 Pc x 7Kg", a plain weight is "7Kg", plain pieces "2 Pieces".
 * Checked baggage, piece concept: "2 Pieces x 23Kg". Weight concept: "25Kg", and over 30Kg
 * "40Kg ... (no single piece over 30Kg)", because no one piece may weigh more than that.
 */
export function formatBaggageItem(item: BaggageItem, kind: 'cabin' | 'checked' = 'cabin'): string {
  const { weightKg, pieces, perPassenger } = item;
  const each = perPassenger ? ' per passenger' : '';
  if (kind === 'checked' && checkedConcept(item) === 'piece') {
    if (pieces === null) return '';
    return `${pieces} ${pieces === 1 ? 'Piece' : 'Pieces'} x ${weightKg ?? STANDARD_PIECE_KG}Kg${each}`;
  }
  if (kind === 'checked') {
    if (weightKg === null) return '';
    return `${weightKg}Kg${each}${weightKg > MAX_PIECE_KG ? ` (no single piece over ${MAX_PIECE_KG}Kg)` : ''}`;
  }
  let text = '';
  if (pieces !== null && weightKg !== null) {
    text = pieces === 1 ? `1 Pc x ${weightKg}Kg` : `${pieces} x ${weightKg}Kg`;
  } else if (weightKg !== null) {
    text = `${weightKg}Kg`;
  } else if (pieces !== null) {
    text = `${pieces} ${pieces === 1 ? 'Piece' : 'Pieces'}`;
  }
  return text && `${text}${each}`;
}

export function baggageLines(allowance: BaggageAllowance, checkedFirst: boolean): string[] {
  const cabin = formatBaggageItem(allowance.cabin, 'cabin');
  const checked = formatBaggageItem(allowance.checked, 'checked');
  const lines = [
    cabin && `* Cabin baggage: ${cabin}.`,
    checked && `* Checked baggage: ${checked}.`,
  ].filter(Boolean) as string[];
  return checkedFirst ? lines.reverse() : lines;
}

export function sameAllowance(a: BaggageAllowance, b: BaggageAllowance): boolean {
  return formatBaggageItem(a.cabin, 'cabin') === formatBaggageItem(b.cabin, 'cabin')
    && formatBaggageItem(a.checked, 'checked') === formatBaggageItem(b.checked, 'checked');
}