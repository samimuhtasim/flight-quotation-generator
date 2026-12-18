import type { FareBreakdown, FareOption, PassengerInfo } from '../types/quotation';

/** Whole currency units. The small nudge stops 0.5 turning into 0.4999 on the way. */
export const whole = (amount: number) => Math.round(Number(amount.toFixed(6)));

/* ------------------------------------------------------------ typed sums */

/**
 * Reads an amount the way a spreadsheet cell would: "43,358", "21679*2",
 * "=21679*2+16259", "21,679 x 2" or "(100 + 50) / 2". Null when it is not a sum.
 * Only numbers, + - * / x and brackets are allowed. Nothing else is ever run.
 */
export function evaluateAmount(input: string): number | null {
  const text = input.trim().replace(/^=/, '').replace(/^[A-Z]{3}(?=[\s\d])/i, '')
    .replace(/(\d),(?=\d{2,3}\b)/g, '$1').replace(/[x×]/gi, '*').replace(/\s+/g, '');
  if (!text || !/^[\d.+\-*/()]+$/.test(text)) return null;
  let at = 0;
  const peek = () => text[at];

  const number = (): number | null => {
    const match = /^\d+(?:\.\d+)?|^\.\d+/.exec(text.slice(at));
    if (!match) return null;
    at += match[0].length;
    return Number(match[0]);
  };
  const factor = (): number | null => {
    if (peek() === '-') {
      at += 1;
      const value = factor();
      return value === null ? null : -value;
    }
    if (peek() === '(') {
      at += 1;
      const value = sum();
      if (value === null || peek() !== ')') return null;
      at += 1;
      return value;
    }
    return number();
  };
  const product = (): number | null => {
    let value = factor();
    while (value !== null && (peek() === '*' || peek() === '/')) {
      const operator = text[at];
      at += 1;
      const next = factor();
      if (next === null || (operator === '/' && next === 0)) return null;
      value = operator === '*' ? value * next : value / next;
    }
    return value;
  };
  function sum(): number | null {
    let value = product();
    while (value !== null && (peek() === '+' || peek() === '-')) {
      const operator = text[at];
      at += 1;
      const next = product();
      if (next === null) return null;
      value = operator === '+' ? value + next : value - next;
    }
    return value;
  }

  const result = sum();
  return result !== null && at === text.length && Number.isFinite(result) && result >= 0 ? result : null;
}

/* --------------------------------------------------------------- passengers */

export function totalPassengers(passengers: PassengerInfo): number {
  const extras = passengers.extraGroups.reduce((sum, group) => sum + group.count, 0);
  return passengers.adults + passengers.children + passengers.infants + extras;
}

/** Everyone except infants, unless the user says otherwise. */
export function farePayingCount(passengers: PassengerInfo): number {
  if (passengers.farePayingOverride !== null) return passengers.farePayingOverride;
  const total = totalPassengers(passengers);
  return passengers.infantsPayFare ? total : total - passengers.infants;
}

/** Nearest whole currency unit, halves rounding up. */
export function perPassengerFare(total: number | null, count: number): number | null {
  if (total === null || count < 1) return null;
  return whole(total / count);
}

/* ------------------------------------------------------------------ prices */

/** Base fare and tax for everyone together, or null while either is missing. */
export function breakdownTotals(breakdown: FareBreakdown, payingCount: number): { base: number; tax: number } | null {
  const base = evaluateAmount(breakdown.baseFare);
  const tax = evaluateAmount(breakdown.tax);
  if (base === null || tax === null) return null;
  if (breakdown.amountsAre === 'total') return { base, tax };
  return payingCount < 1 ? null : { base: base * payingCount, tax: tax * payingCount };
}

export interface FarePrices {
  /** Before discount. */
  regular: number | null;
  /** After discount. */
  discounted: number | null;
  regularEach: number | null;
  discountedEach: number | null;
  /** The base fare and tax behind a worked out price. */
  totals: { base: number; tax: number } | null;
}

const NO_PRICES: FarePrices = { regular: null, discounted: null, regularEach: null, discountedEach: null, totals: null };

/**
 * The prices a fare shows. Worked out from base fare and tax when there is a breakdown:
 * - before discount is base fare plus tax, as it is;
 * - after discount is base x (1 - discount%) + tax, plus any card machine charge, rounded to
 *   whole units per passenger, and the total is that per passenger price x passengers.
 * AIT is not part of the customer's price. It only counts towards supplier payable.
 */
export function farePrices(fare: FareOption, payingCount: number): FarePrices {
  if (!fare.breakdown) {
    const each = (total: number | null, override: number | null) => override ?? perPassengerFare(total, payingCount);
    return {
      regular: fare.regularTotal,
      discounted: fare.discountedTotal,
      regularEach: each(fare.regularTotal, fare.regularPerPassengerOverride),
      discountedEach: each(fare.discountedTotal, fare.discountedPerPassengerOverride),
      totals: null,
    };
  }
  const totals = breakdownTotals(fare.breakdown, payingCount);
  if (!totals) return NO_PRICES;
  const { discountPercent, posChargePercent } = fare.breakdown;
  const regular = whole(totals.base + totals.tax);
  const exact = (totals.base * (1 - (discountPercent ?? 0) / 100) + totals.tax) * (1 + (posChargePercent ?? 0) / 100);
  const discountedEach = perPassengerFare(exact, payingCount);
  return {
    regular,
    discounted: discountedEach === null ? whole(exact) : discountedEach * payingCount,
    regularEach: perPassengerFare(regular, payingCount),
    discountedEach,
    totals,
  };
}

/** True when the fare has anything typed in that could become a price. */
export function fareHasContent(fare: FareOption): boolean {
  return fare.regularTotal !== null || fare.discountedTotal !== null
    || Boolean(fare.breakdown && (fare.breakdown.baseFare.trim() || fare.breakdown.tax.trim()));
}

export interface FareLine {
  kind: 'before' | 'after' | 'single';
  total: number;
  /** Null when there is one payer, because the total already says it. */
  perPassenger: number | null;
}

export function buildFareLines(fare: FareOption, payingCount: number): FareLine[] {
  const prices = farePrices(fare, payingCount);
  // A per passenger price typed by hand always shows. A worked out one only when there are several payers.
  const typed = !fare.breakdown;
  const regularEach = (typed ? fare.regularPerPassengerOverride : null) ?? (payingCount > 1 ? prices.regularEach : null);
  const discountedEach = (typed ? fare.discountedPerPassengerOverride : null) ?? (payingCount > 1 ? prices.discountedEach : null);
  const { regular, discounted } = prices;
  if (regular !== null && discounted !== null) {
    return [
      { kind: 'before', total: regular, perPassenger: regularEach },
      { kind: 'after', total: discounted, perPassenger: discountedEach },
    ];
  }
  if (discounted !== null) return [{ kind: 'single', total: discounted, perPassenger: discountedEach }];
  if (regular !== null) return [{ kind: 'single', total: regular, perPassenger: regularEach }];
  return [];
}
