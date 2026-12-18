/**
 * Supplier payable and margin, for whoever shares quotations. Nothing here is ever
 * printed in a quotation: the formatter does not import this file.
 *
 *   commission       = airline base fare x commission%
 *   AIT              = 0.3% x ((airline base fare - commission) + tax)
 *   supplier payable = (airline base fare - commission) + tax + AIT
 *   margin           = quoted price - supplier payable
 *
 * Fares taken from the GoZayaan website or GoZayaan Pro already carry the airline's
 * markup on the base fare, so airline base fare = base fare / (1 + markup%).
 */
import type { CommissionDirection, FareOption, FlightSegment, FareSource, Quotation } from '../types/quotation';
import { findAirport, findAirportByName, fold } from './airportLookup';
import { findAirlineByName } from './airlineLookup';
import { farePrices, whole } from './fareCalculator';

export const AIT_PERCENT = 0.3;
const HOME_COUNTRY = 'BD';

export const DIRECTION_LABELS: Record<CommissionDirection, string> = {
  outbound: 'Outbound',
  inbound: 'Inbound',
  soto: 'SOTO',
};

export const SOURCE_LABELS: Record<FareSource, string> = {
  gds: 'GDS or airline system',
  gozayaan: 'GoZayaan website or Pro',
};

/** One cell of the list. `percent` is null where the list says "-", meaning not offered. */
export interface Rate {
  percent: number | null;
  /** Anything written beside the number, such as "Except infant". */
  note: string;
}

export interface CommissionRow {
  /** Two character airline code. */
  airline: string;
  active: boolean;
  flightType: string;
  commission: Record<CommissionDirection, Rate>;
  markup: Record<CommissionDirection, Rate>;
}

export interface CommissionList {
  /** Where the list came from, such as the sheet's title line. */
  source: string;
  rows: CommissionRow[];
}

/**
 * Two character code of the airline flying the first flight. The flight number
 * decides, even for an airline the app does not know by name. Otherwise the name.
 */
export function tripAirline(quotation: Pick<Quotation, 'segments' | 'airlines'>): string | null {
  const first = quotation.segments.find((segment) => segment.flightNumber.trim() || segment.airline.trim());
  const fromNumber = first && /^([A-Z][A-Z0-9]|\d[A-Z])\s?-?\d{1,4}$/i.exec(first.flightNumber.trim())?.[1];
  if (fromNumber) return fromNumber.toUpperCase();
  const name = first?.airline || quotation.airlines[0] || '';
  return findAirlineByName(name)?.code ?? null;
}

function countryOf(code: string, city: string): string | null {
  return findAirport(code)?.country ?? (city ? findAirportByName(fold(city))?.country ?? null : null);
}

/**
 * Outbound: the trip starts in Bangladesh. Inbound: it starts abroad and touches
 * Bangladesh. SOTO: no Bangladesh airport at all. Null while no airport is known.
 */
export function tripDirection(segments: FlightSegment[]): CommissionDirection | null {
  const ends = segments.flatMap((segment) => [
    countryOf(segment.originCode, segment.originCity),
    countryOf(segment.destinationCode, segment.destinationCity),
  ]);
  if (ends.every((country) => country === null)) return null;
  const start = ends.find((country) => country !== null);
  if (start === HOME_COUNTRY) return 'outbound';
  return ends.includes(HOME_COUNTRY) ? 'inbound' : 'soto';
}

export interface MarginWorking {
  airline: string | null;
  row: CommissionRow | null;
  direction: CommissionDirection | null;
  /** Commission percent in use: typed in the fare box, or from the list. */
  commissionPercent: number;
  markupPercent: number;
  /** True while the fare source still has to be chosen. */
  needsSource: boolean;
  airlineBase: number;
  commission: number;
  ait: number;
  supplierPayable: number;
  quoted: number;
  margin: number;
  notes: string[];
}

/** Everything the margin box shows, or null until base fare, tax and a price are known. */
export function workOutMargin(
  fare: FareOption, quotation: Pick<Quotation, 'segments' | 'airlines'>, list: CommissionList | null, payingCount: number,
): MarginWorking | null {
  const { breakdown } = fare;
  if (!breakdown) return null;
  const prices = farePrices(fare, payingCount);
  const quoted = prices.discounted ?? prices.regular;
  if (!prices.totals || quoted === null) return null;

  const choice = breakdown.commission;
  const airline = choice.airline ?? tripAirline(quotation);
  const row = list?.rows.find((item) => item.airline === airline) ?? null;
  const direction = choice.direction ?? tripDirection(quotation.segments);
  const notes: string[] = [];

  const listed = row && direction ? row.commission[direction] : null;
  const markup = row && direction ? row.markup[direction].percent ?? 0 : 0;
  if (airline && list && !row) notes.push(`${airline} is not in the commission list. Type its commission.`);
  if (row && !row.active) notes.push(`${row.airline} is marked Deactive in the commission list.`);
  if (listed && listed.percent === null && choice.percent === null) {
    notes.push(`The list shows no ${DIRECTION_LABELS[direction!]} commission for ${row!.airline}, so 0% is used.`);
  }
  if (listed?.note && choice.percent === null) notes.push(`The list says: ${listed.percent ?? 0}% ${listed.note}.`);

  const commissionPercent = choice.percent ?? listed?.percent ?? 0;
  const needsSource = markup > 0 && choice.source === null;
  const airlineBase = choice.source === 'gozayaan' && markup > 0 ? prices.totals.base / (1 + markup / 100) : prices.totals.base;
  const commission = airlineBase * (commissionPercent / 100);
  const beforeAit = airlineBase - commission + prices.totals.tax;
  const ait = beforeAit * (AIT_PERCENT / 100);
  const supplierPayable = whole(beforeAit + ait);
  return {
    airline, row, direction, commissionPercent, markupPercent: markup, needsSource,
    airlineBase: whole(airlineBase), commission: whole(commission), ait: whole(ait), supplierPayable,
    quoted, margin: quoted - supplierPayable, notes,
  };
}
