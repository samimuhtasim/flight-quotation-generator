import type { FareBreakdown, FareOption, PassengerInfo } from '../types/quotation';

/** Whole currency units. The small nudge stops 0.5 turning into 0.4999 on the way. */
const whole = (amount: number) => Math.round(Number(amount.toFixed(6)));

/**
 * The FlightCalc "Payable" cell:
 * (base x (1 - discount%) + markup + tax + AIT% x (base + tax)) x (1 + POS charge%), rounded.
 */
export function payableAt(breakdown: FareBreakdown, discountPercent: number, includeMarkup = true): number | null {
  const { baseFare: base, tax } = breakdown;
  if (base === null || tax === null) return null;
  const ait = ((breakdown.aitPercent ?? 0) / 100) * (base + tax);
  const markup = includeMarkup ? breakdown.markup ?? 0 : 0;
  return whole((base * (1 - discountPercent / 100) + markup + tax + ait) * (1 + (breakdown.posChargePercent ?? 0) / 100));
}

export interface FareWorking {
  /** Before discount: base fare plus tax. */
  regular: number;
  /** After discount: the sheet's Payable. */
  discounted: number;
  /** The price at the net discount, without markup. */
  net: number;
  /** What is kept over the net price. Never printed in a quotation. */
  margin: number;
}

export function workOutFare(breakdown: FareBreakdown, netDiscountPercent: number): FareWorking | null {
  const discounted = payableAt(breakdown, breakdown.discountPercent ?? 0);
  const net = payableAt(breakdown, netDiscountPercent, false);
  if (discounted === null || net === null) return null;
  return { regular: whole(breakdown.baseFare! + breakdown.tax!), discounted, net, margin: discounted - net };
}

/** A fare with new breakdown values, and the prices worked out from them. */
export function withBreakdown(fare: FareOption, breakdown: FareBreakdown, netDiscountPercent: number): FareOption {
  const working = workOutFare(breakdown, netDiscountPercent);
  return {
    ...fare,
    breakdown,
    regularTotal: working?.regular ?? null,
    discountedTotal: working?.discounted ?? null,
    regularPerPassengerOverride: null,
    discountedPerPassengerOverride: null,
  };
}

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
  return Math.round(total / count);
}

export interface FareLine {
  kind: 'before' | 'after' | 'single';
  total: number;
  /** Null when there is one payer, because the total already says it. */
  perPassenger: number | null;
}

export function buildFareLines(fare: FareOption, payingCount: number): FareLine[] {
  const perPassenger = (total: number, override: number | null) =>
    override ?? (payingCount > 1 ? perPassengerFare(total, payingCount) : null);

  const regular = fare.regularTotal;
  const discounted = fare.discountedTotal;
  if (regular !== null && discounted !== null) {
    return [
      { kind: 'before', total: regular, perPassenger: perPassenger(regular, fare.regularPerPassengerOverride) },
      { kind: 'after', total: discounted, perPassenger: perPassenger(discounted, fare.discountedPerPassengerOverride) },
    ];
  }
  if (discounted !== null) {
    return [{ kind: 'single', total: discounted, perPassenger: perPassenger(discounted, fare.discountedPerPassengerOverride) }];
  }
  if (regular !== null) {
    return [{ kind: 'single', total: regular, perPassenger: perPassenger(regular, fare.regularPerPassengerOverride) }];
  }
  return [];
}