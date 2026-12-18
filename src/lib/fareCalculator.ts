import type { FareOption, PassengerInfo } from '../types/quotation';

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