/**
 * Puts flights from several screenshots into travel order. Upload order is never
 * trusted: dates, times, airport continuity and printed labels decide.
 */
import { findAirport } from '../lib/airportLookup';
import { addDays, daysBetween, makeDate, minutesBetween } from '../lib/dateFormatter';
import type { Direction, TripType } from '../types/quotation';
import type { Confidence, ReviewField, ReviewSegment, SegmentFieldKey } from '../types/ocr';
import type { RawSegment } from './rawSegment';
import { hasYear } from './tokens';

type End = 'origin' | 'destination';

/** Where this sales team's trips usually begin. Only used to order flights that show no year. */
const HOME_COUNTRY = 'BD';
/** Days. A possible order that makes the trip this much longer is not the real one. */
const CLEARLY_SHORTER = 90;

const code = (segment: RawSegment, end: End) =>
  segment.fields[`${end}Code`].value ?? segment.fields[`${end}City`].value ?? '';
const departureOf = (segment: RawSegment) => segment.fields.departureDate.value;
const monthDay = (date: string) => date.slice(-5);

export const describe = (segment: Pick<RawSegment, 'fields'>): string => {
  const name = (end: End) => segment.fields[`${end}Code`].value ?? segment.fields[`${end}City`].value ?? 'unknown';
  return `${name('origin')} to ${name('destination')}`;
};

/* ---------------------------------------------------- repeated screenshots */

const sameDate = (a: string | null, b: string | null) => a !== null && b !== null
  && monthDay(a) === monthDay(b) && (!hasYear(a) || !hasYear(b) || a === b);

/** "EK 017" and "EK 17" are the same flight. */
const sameNumber = (a: string | null, b: string | null) => a !== null && b !== null
  && a.replace(/\b0+(?=\d)/, '') === b.replace(/\b0+(?=\d)/, '');

function isSameFlight(a: RawSegment, b: RawSegment): boolean {
  const sameRoute = code(a, 'origin') === code(b, 'origin')
    && code(a, 'destination') === code(b, 'destination') && code(a, 'origin') !== '';
  const [numberA, numberB] = [a.fields.flightNumber.value, b.fields.flightNumber.value];
  return sameRoute && (sameNumber(numberA, numberB) || sameDate(departureOf(a), departureOf(b)));
}

/** True for an arrival date that was filled in from the clock times, not read. */
const isAssumed = (segment: RawSegment, key: SegmentFieldKey) =>
  key === 'arrivalDate' && segment.arrivalOffset === 0 && segment.fields.arrivalDate.confidence === 'review';

function mergeField(a: RawSegment, b: RawSegment, key: SegmentFieldKey): ReviewField<string> {
  const [first, second] = [a.fields[key], b.fields[key]];
  if (second.value === null && !second.conflict) return first;
  if (first.value === null && !first.conflict) return second;
  const isDate = key === 'departureDate' || key === 'arrivalDate';
  const agrees = isDate ? sameDate(first.value, second.value) : key === 'flightNumber' && sameNumber(first.value, second.value);
  if (first.value === second.value || agrees) {
    const addsYear = isDate && hasYear(second.value!) && !hasYear(first.value!);
    return addsYear || (second.confidence === 'high' && first.confidence !== 'high') ? second : first;
  }
  if (isAssumed(a, key)) return second;
  if (isAssumed(b, key)) return first;
  const candidates = [
    ...(first.conflict ?? [{ value: first.value!, source: first.source! }]),
    { value: second.value!, source: second.source! },
  ];
  return {
    value: null,
    confidence: 'review',
    conflict: candidates.filter((item, index) => candidates.findIndex((other) => other.value === item.value) === index),
    note: 'Screenshots disagree. Choose one.',
  };
}

function mergeFlights(a: RawSegment, b: RawSegment): RawSegment {
  const keys = Object.keys(a.fields) as SegmentFieldKey[];
  return {
    ...a,
    fields: Object.fromEntries(keys.map((key) => [key, mergeField(a, b, key)])) as RawSegment['fields'],
    direction: a.direction ?? b.direction,
    weekday: a.weekday ?? b.weekday,
    arrivalOffset: isAssumed(a, 'arrivalDate') ? b.arrivalOffset : a.arrivalOffset,
  };
}

export function mergeRepeatedFlights(segments: RawSegment[]): RawSegment[] {
  const merged: RawSegment[] = [];
  for (const segment of segments) {
    const index = merged.findIndex((other) => isSameFlight(other, segment));
    if (index === -1) merged.push(segment);
    else merged[index] = mergeFlights(merged[index], segment);
  }
  return merged;
}

/* ------------------------------------------------------------------- order */

/**
 * Gives every flight a comparable date. Year free dates are placed on a made up
 * calendar that rolls into the next year when the month goes backwards. These
 * dates are for comparing only and never reach the form.
 */
function comparableDates(segments: RawSegment[]): { departure: string; arrival: string }[] {
  const known = segments.map(departureOf).find((date) => date !== null && hasYear(date));
  let year = known ? Number(known.slice(0, 4)) : 2001;
  let previous = '';
  return segments.map((segment) => {
    const place = (date: string | null, after: string): string => {
      if (!date) return '';
      if (hasYear(date)) return date;
      const [month, day] = monthDay(date).split('-').map(Number);
      const here = makeDate(year, month, day) ?? `${year}-${monthDay(date)}`;
      if (after && here < after) return makeDate(year + 1, month, day) ?? `${year + 1}-${monthDay(date)}`;
      return here;
    };
    const departure = place(departureOf(segment), previous);
    if (departure) {
      year = Number(departure.slice(0, 4));
      previous = departure;
    }
    const arrival = segment.arrivalOffset !== null && departure
      ? addDays(departure, segment.arrivalOffset)
      : place(segment.fields.arrivalDate.value, departure);
    return { departure, arrival };
  });
}

interface Ordering {
  segments: RawSegment[];
  notes: string[];
}

function orderByDate(segments: RawSegment[]): Ordering {
  const clock = (segment: RawSegment) => segment.fields.departureTime.value ?? '99:99';
  if (segments.every((segment) => hasYear(departureOf(segment)!))) {
    const key = (segment: RawSegment) => `${departureOf(segment)} ${clock(segment)}`;
    return { segments: [...segments].sort((a, b) => key(a).localeCompare(key(b))), notes: [] };
  }

  // Without years, a December to January trip sorts backwards. Try each starting point.
  const key = (segment: RawSegment) => `${monthDay(departureOf(segment)!)} ${clock(segment)}`;
  const byMonthDay = [...segments].sort((a, b) => key(a).localeCompare(key(b)));
  const startsDay = (index: number) => index === 0 || departureOf(byMonthDay[index]) !== departureOf(byMonthDay[index - 1]);
  const options = byMonthDay.map((_, start) => start).filter(startsDay).map((start) => {
    const list = [...byMonthDay.slice(start), ...byMonthDay.slice(0, start)];
    const dates = comparableDates(list);
    let labels = 0;
    list.slice(1).forEach((segment, index) => {
      if (list[index].direction === 'return' && segment.direction === 'departure') labels -= 1;
    });
    const span = daysBetween(dates[0].departure, dates[dates.length - 1].departure) ?? 999;
    const home = findAirport(code(list[0], 'origin'))?.country === HOME_COUNTRY ? 1 : 0;
    return { list, start, labels, home, span };
  }).sort((a, b) => b.labels - a.labels
    // A much shorter trip is the real one. The home airport only settles close calls.
    || (Math.abs(a.span - b.span) > CLEARLY_SHORTER ? a.span - b.span : 0)
    || b.home - a.home || a.span - b.span || a.start - b.start);

  const best = options[0];
  const labelled = best.list.every((segment) => segment.direction !== null);
  // Sure when the labels say so, when every other order makes a far longer trip,
  // or when the home airport and the shortest trip agree.
  const agreed = options.every((option) => option === best || option.span - best.span > CLEARLY_SHORTER)
    || (best.home === 1 && options.every((option) => best.span <= option.span));
  return {
    segments: best.list,
    notes: options.length > 1 && !labelled && !agreed
      ? ['The dates have no year, so the trip could begin with a different flight. Check which one is first.']
      : [],
  };
}

/** Last resort when dates are missing: follow the airports. */
function orderByAirports(segments: RawSegment[]): Ordering {
  const rank = (segment: RawSegment) => (segment.direction === 'return' ? 1 : 0);
  const waiting = [...segments].sort((a, b) => rank(a) - rank(b));
  const arrivesAt = new Set(segments.map((segment) => code(segment, 'destination')));
  const first = waiting.findIndex((segment) => rank(segment) === rank(waiting[0]) && !arrivesAt.has(code(segment, 'origin')));
  const ordered = waiting.splice(Math.max(0, first), 1);
  while (waiting.length > 0) {
    const here = code(ordered[ordered.length - 1], 'destination');
    const next = waiting.findIndex((segment) => code(segment, 'origin') === here);
    ordered.push(...waiting.splice(Math.max(0, next), 1));
  }
  return { segments: ordered, notes: ['Some flights have no date, so the order follows the airports. Check it.'] };
}

/* ---------------------------------------------------------------- journeys */

export interface Sequenced {
  segments: ReviewSegment[];
  tripType: ReviewField<TripType>;
  notes: string[];
}

const range = (from: number, to: number) => Array.from({ length: to - from }, (_, index) => from + index);

export function sequenceFlights(raw: RawSegment[]): Sequenced {
  if (raw.length === 0) return { segments: [], tripType: { value: null, confidence: 'missing' }, notes: [] };
  const ordering: Ordering = raw.length === 1 ? { segments: raw, notes: [] }
    : raw.every((segment) => departureOf(segment) !== null) ? orderByDate(raw) : orderByAirports(raw);
  const { segments } = ordering;
  const notes = [...ordering.notes];
  const dates = comparableDates(segments);

  const waits = segments.slice(1).map((segment, index) => {
    const previous = segments[index];
    const connected = code(previous, 'destination') === code(segment, 'origin');
    const minutes = minutesBetween(
      dates[index].arrival, previous.fields.arrivalTime.value ?? '',
      dates[index + 1].departure, segment.fields.departureTime.value ?? '',
    );
    const days = daysBetween(dates[index].departure, dates[index + 1].departure);
    if (connected && minutes !== null && minutes < 0) {
      notes.push(`${describe(segment)} departs before ${describe(previous)} lands. Check the dates.`);
    }
    return { connected, minutes: minutes ?? (days === null ? null : days * 1440) };
  });

  const journeys: number[][] = [[0]];
  waits.forEach(({ connected, minutes }, index) => {
    const [previous, next] = [segments[index], segments[index + 1]];
    const bothLabelled = previous.direction !== null && next.direction !== null;
    const breaks = bothLabelled
      ? previous.direction !== next.direction
      : !connected || minutes === null || minutes >= 1440;
    if (breaks) {
      journeys.push([index + 1]);
      return;
    }
    journeys[journeys.length - 1].push(index + 1);
    if (!connected) notes.push(`${describe(previous)} does not connect with ${describe(next)}. A flight may be missing.`);
  });

  // A same day return looks like one long journey that ends where it began. Split it at the longest stay.
  const closesLoop = code(segments[0], 'origin') === code(segments[segments.length - 1], 'destination');
  if (journeys.length === 1 && segments.length > 1 && closesLoop) {
    const longest = waits.reduce((best, wait, index) => ((wait.minutes ?? 0) > (waits[best].minutes ?? 0) ? index : best), 0);
    journeys.splice(0, 1, range(0, longest + 1), range(longest + 1, segments.length));
    if (segments.length > 2) notes.push('The outbound and return flights are close together. Check where the return begins.');
  }

  const start = code(segments[0], 'origin');
  const end = code(segments[segments.length - 1], 'destination');
  const comesBack = journeys.length > 1 && (end === start || sharesCountry(start, end));
  const tripType = decideTripType(segments, journeys, comesBack);
  if (journeys.length > 2) notes.push(`${journeys.length} separate journeys were found. Check the trip type and the order.`);

  const directionOf = (journey: number): { direction: Direction; confidence: Confidence } => {
    const labels = new Set(journeys[journey].map((index) => segments[index].direction).filter((label) => label !== null));
    if (labels.size === 1) return { direction: [...labels][0], confidence: 'high' };
    const isLast = journey > 0 && journey === journeys.length - 1;
    const direction = isLast && (comesBack || journeys.length === 2) ? 'return' : 'departure';
    return { direction, confidence: ordering.notes.length > 0 || journeys.length > 2 ? 'review' : 'high' };
  };

  return {
    tripType,
    notes: [...new Set(notes)],
    segments: journeys.flatMap((journey, journeyIndex) => {
      const { direction, confidence } = directionOf(journeyIndex);
      return journey.map((index): ReviewSegment => {
        return { ...segments[index], direction, directionConfidence: confidence };
      });
    }),
  };
}

function sharesCountry(a: string, b: string): boolean {
  const [first, second] = [findAirport(a), findAirport(b)];
  return first !== undefined && first.country === second?.country;
}

function decideTripType(segments: RawSegment[], journeys: number[][], comesBack: boolean): ReviewField<TripType> {
  if (journeys.length === 1) {
    // A lone return label means the departure screenshot is missing.
    return segments.every((segment) => segment.direction === 'return')
      ? { value: 'round-trip', confidence: 'review', note: 'Only a return flight was found.' }
      : { value: 'one-way', confidence: 'high' };
  }
  if (journeys.length > 2 || !comesBack) return { value: 'multi-city', confidence: 'review', note: 'Check the trip type.' };
  const [out, back] = journeys;
  const closes = code(segments[out[out.length - 1]], 'destination') === code(segments[back[0]], 'origin')
    && code(segments[out[0]], 'origin') === code(segments[back[back.length - 1]], 'destination');
  return { value: closes ? 'round-trip' : 'open-jaw', confidence: 'high' };
}
