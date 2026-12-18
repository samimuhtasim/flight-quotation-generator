/**
 * Turns recognised screenshots into one reviewable set of values.
 *
 * Deterministic: the same text always gives the same result, and nothing is
 * filled in that the screenshots do not show.
 */
import { perPassengerFare } from '../lib/fareCalculator';
import { formatAmount } from '../lib/currencyFormatter';
import type { Direction } from '../types/quotation';
import {
  SCALAR_KEYS, type ImageCategory, type OcrPage, type ReviewCondition, type ReviewField, type ReviewModel, type ReviewSegment, type ScalarKey,
} from '../types/ocr';
import { findAirlineNames, parseCards } from './cardParser';
import {
  parseBaggage, parseConditions, parseFares, parsePassengers, type BaggageFinding, type FareFinding, type PassengerFinding,
} from './detailParsers';
import { parseGdsRows } from './gdsParser';
import type { RawSegment } from './rawSegment';
import { datesFromWeekdays, findYearHint, upcomingYear, withYear } from './reviewModel';
import { mergeRepeatedFlights, sequenceFlights } from './sequencer';
import { findPlaces, findTimes } from './tokens';

interface PageResult {
  page: OcrPage;
  flights: RawSegment[];
  baggage: BaggageFinding[];
  fares: FareFinding[];
  passengers: PassengerFinding[];
  conditions: ReviewCondition[];
  airline: string;
}

function parsePage(page: OcrPage): PageResult {
  const { category } = page;
  const readsFlights = category === null || category === 'flights' || category === 'departure' || category === 'return';
  const gds = readsFlights ? parseGdsRows(page) : { segments: [], usedRows: new Set<number>() };
  const flights = readsFlights ? [...gds.segments, ...parseCards(page, gds.usedRows)] : [];
  if (category === 'departure' || category === 'return') flights.forEach((flight) => { flight.direction = category; });

  const wants = (kind: ImageCategory) => readsFlights || category === kind;
  const baggage = wants('baggage') ? parseBaggage(page, gds.usedRows) : { findings: [], notIncluded: [] };
  return {
    page,
    flights,
    baggage: baggage.findings,
    fares: wants('fare') ? parseFares(page, gds.usedRows) : [],
    passengers: wants('passenger') || category === 'fare' ? parsePassengers(page, gds.usedRows) : [],
    conditions: [...parseConditions(page, gds.usedRows), ...baggage.notIncluded],
    airline: findAirlineNames(page.rows)[0]?.value ?? '',
  };
}

/* ------------------------------------------------------- combining screens */

type Reading = ReviewField & { value: string | number | boolean };

function combine(readings: Reading[]): ReviewField {
  if (readings.length === 0) return { value: null, confidence: 'missing' };
  const distinct = readings.filter((reading, index) => readings.findIndex((other) => other.value === reading.value) === index);
  if (distinct.length === 1) return readings.find((reading) => reading.confidence === 'high') ?? readings[0];
  return {
    value: null,
    confidence: 'review',
    conflict: distinct.map((reading) => ({ value: reading.value, source: reading.source! })),
    note: 'The screenshots disagree. Choose one.',
  };
}

function directionOfBaggage(finding: BaggageFinding, segments: ReviewSegment[], pageDirection: Direction | null): Direction | null {
  if (finding.direction) return finding.direction;
  if (finding.route) {
    const [from, to] = finding.route;
    const leg = segments.find((segment) => segment.fields.originCode.value === from && segment.fields.destinationCode.value === to);
    if (leg) return leg.direction;
    for (const direction of ['departure', 'return'] as const) {
      const group = segments.filter((segment) => segment.direction === direction);
      if (group[0]?.fields.originCode.value === from && group[group.length - 1]?.fields.destinationCode.value === to) return direction;
    }
  }
  return pageDirection;
}

function addBaggage(results: PageResult[], segments: ReviewSegment[], add: (key: ScalarKey, reading: Reading) => void) {
  const twoWay = segments.some((segment) => segment.direction === 'return');
  for (const { page, baggage } of results) {
    const onPage = new Set(segments.filter((segment) => segment.source.imageId === page.imageId).map((segment) => segment.direction));
    const pageDirection = page.category === 'departure' || page.category === 'return' ? page.category
      : onPage.size === 1 ? [...onPage][0] : null;
    for (const finding of baggage) {
      const known = twoWay ? directionOfBaggage(finding, segments, pageDirection) : 'departure';
      const note = finding.note ?? (known ? undefined : 'The screenshot does not say which flight this is for. Both are filled.');
      for (const direction of known ? [known] : (['departure', 'return'] as const)) {
        const name = `${direction}${finding.kind === 'cabin' ? 'Cabin' : 'Checked'}` as const;
        const base = { confidence: note ? 'review' as const : finding.confidence, note, source: finding.source };
        if (finding.weightKg !== null) add(`${name}Weight`, { ...base, value: finding.weightKg });
        if (finding.pieces !== null) add(`${name}Pieces`, { ...base, value: finding.pieces });
      }
    }
  }
}

function categorise(result: PageResult, segments: ReviewSegment[]): ImageCategory {
  if (result.flights.length > 0) {
    const ids = new Set(result.flights.map((flight) => flight.id));
    const mine = segments.filter((segment) => ids.has(segment.id) || segment.source.imageId === result.page.imageId);
    const returns = mine.filter((segment) => segment.direction === 'return').length;
    if (returns === 0) return 'departure';
    return returns === mine.length ? 'return' : 'flights';
  }
  const scores: [ImageCategory, number][] = [
    ['baggage', result.baggage.length * 2],
    ['fare', result.fares.length * 2],
    ['passenger', result.passengers.filter((item) => item.key !== 'cabinClass').length],
  ];
  const [best, score] = scores.sort((a, b) => b[1] - a[1])[0];
  return score > 0 ? best : 'other';
}

export function buildReview(pages: OcrPage[], today: string): ReviewModel {
  const results = pages.map(parsePage);
  const flights = datesFromWeekdays(mergeRepeatedFlights(results.flatMap((result) => result.flights)), today);
  const { segments, tripType, notes: sequenceNotes } = sequenceFlights(flights);
  for (const segment of segments) {
    for (const key of ['departureDate', 'arrivalDate'] as const) {
      const field = segment.fields[key];
      if (field.value && !field.partial) segment.fields[key] = { ...field, partial: field.value };
    }
  }

  const readings = new Map<ScalarKey, Reading[]>();
  const add = (key: ScalarKey, reading: Reading) => readings.set(key, [...(readings.get(key) ?? []), reading]);
  const notes: string[] = [];

  addBaggage(results, segments, add);
  const seatTotals: Reading[] = [];
  for (const { passengers, fares } of results) {
    for (const { key, value, confidence, source } of passengers) {
      if (key === 'total') seatTotals.push({ value, confidence, source });
      else add(key, { value, confidence, source });
    }
    for (const { key, value, currency, confidence, note, source } of fares) {
      add(key, { value, confidence, note, source });
      if (currency) add('currency', { value: currency, confidence, source });
    }
  }

  const scalars = Object.fromEntries(SCALAR_KEYS.map((key) => [key, combine(readings.get(key) ?? [])])) as ReviewModel['scalars'];
  const count = (key: ScalarKey) => Number(scalars[key].value ?? 0);
  const payers = count('adults') + count('children');

  const seats = combine(seatTotals);
  if (payers === 0 && typeof seats.value === 'number') {
    scalars.adults = {
      ...scalars.adults,
      source: seats.source,
      note: `The screenshot shows ${seats.value} ${seats.value === 1 ? 'passenger' : 'passengers'} without saying adults or children.`,
      suggestion: { value: seats.value, label: `Use ${seats.value} ${seats.value === 1 ? 'adult' : 'adults'}` },
    };
  }
  if (results.some((result) => result.baggage.length > 0)) {
    const stated = results.flatMap((result) => result.baggage).find((finding) => finding.perPassenger);
    const alone = payers === 1 && count('infants') === 0;
    scalars.baggagePerPassenger = stated ? { value: true, confidence: 'high', source: stated.source }
      : alone ? { value: false, confidence: 'high', note: 'One passenger, so "per passenger" is not needed.' }
        : { value: true, confidence: 'review', note: 'The screenshot does not say whether the allowance is per passenger.' };
  }
  crossCheckFares(scalars, payers);

  const conditions: ReviewCondition[] = [];
  for (const condition of results.flatMap((result) => result.conditions)) {
    if (!conditions.some((other) => other.conditionId === condition.conditionId && other.text === condition.text)) conditions.push(condition);
  }

  for (const result of results) {
    const found = result.flights.length + result.baggage.length + result.fares.length + result.passengers.length + result.conditions.length;
    const hasPartOfFlight = result.flights.length === 0 && findTimes(result.page.rows).length > 0 && findPlaces(result.page.rows).length > 0;
    if (hasPartOfFlight) notes.push(`Only part of a flight could be read on ${result.page.imageName}. Add that flight by hand, or use a clearer screenshot.`);
    else if (found === 0) notes.push(`Nothing useful was found on ${result.page.imageName}. Try cropping it, or enter the details by hand.`);
  }

  const draft = withYear({
    segments,
    tripType,
    pageAirline: segments.some((segment) => segment.fields.airline.value) ? '' : results.map((result) => result.airline).find(Boolean) ?? '',
    scalars,
    conditions,
    needsYear: false,
    year: null,
    yearHint: null,
    sequenceNotes,
    orderConfirmed: false,
    notes,
    categories: Object.fromEntries(results.map((result) => [result.page.imageId, {
      category: result.page.category ?? categorise(result, segments),
      automatic: result.page.category === null,
    }])),
  }, null);
  // Nobody should have to pick a year. Weekdays decide it, otherwise the next date it can be.
  // The review screen still shows the year, so it can be changed.
  const yearHint = findYearHint(draft, today);
  const year = draft.needsYear ? yearHint ?? upcomingYear(draft, today) : null;
  return { ...(year === null ? draft : withYear(draft, year)), yearHint };
}

/** Compares printed per passenger fares with the totals. Never replaces either. */
function crossCheckFares(scalars: ReviewModel['scalars'], payers: number) {
  for (const [totalKey, eachKey] of [['regularTotal', 'regularPerPassenger'], ['discountedTotal', 'discountedPerPassenger']] as const) {
    const total = scalars[totalKey];
    const each = scalars[eachKey];
    if (typeof each.value !== 'number' || payers === 0) continue;
    if (typeof total.value === 'number') {
      const worked = perPassengerFare(total.value, payers);
      if (worked !== each.value) {
        scalars[eachKey] = {
          ...each,
          confidence: 'review',
          note: `The total divided by ${payers} is ${formatAmount(worked!)}. Check the total and the passenger count.`,
        };
      }
    } else if (!total.conflict) {
      const value = each.value * payers;
      scalars[totalKey] = {
        ...total,
        source: each.source,
        note: 'Only a per passenger fare was found.',
        suggestion: { value, label: `Use ${formatAmount(each.value)} x ${payers} = ${formatAmount(value)}` },
      };
    }
  }
}
