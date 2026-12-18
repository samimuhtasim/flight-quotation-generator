/** Edits made on the review screen. Pure functions, so they are easy to test. */
import { findAirport } from '../lib/airportLookup';
import { addDays, daysBetween, makeDate, weekdayOf } from '../lib/dateFormatter';
import type { Direction, JourneyStart } from '../types/quotation';
import type {
  Confidence, ReviewCondition, ReviewField, ReviewModel, ReviewSegment, ScalarKey, SegmentFieldKey,
} from '../types/ocr';
import { emptyFields, type RawSegment } from './rawSegment';
import { hasYear } from './tokens';

const DATE_KEYS = ['departureDate', 'arrivalDate'] as const;

export function needsYear(model: ReviewModel): boolean {
  return model.segments.some((segment) => DATE_KEYS.some((key) => {
    const { value } = segment.fields[key];
    return value !== null && !hasYear(value);
  }));
}

/**
 * Applies the travel year the user confirmed. The year belongs to the first
 * flight. Later flights move into the next year when the calendar wraps round.
 */
export function withYear(model: ReviewModel, year: number | null): ReviewModel {
  let current = year;
  let previous = '';
  const segments = model.segments.map((segment) => {
    const fields = { ...segment.fields };
    const place = (field: ReviewField<string>, after: string): ReviewField<string> => {
      if (field.edited || !field.partial || hasYear(field.partial)) return field;
      if (current === null) return { ...field, value: field.partial };
      const [month, day] = field.partial.slice(-5).split('-').map(Number);
      let value = makeDate(current, month, day);
      if (value && after && value < after) value = makeDate(current + 1, month, day);
      return value ? { ...field, value } : { ...field, value: null, confidence: 'missing', note: 'This day does not exist in the chosen year.' };
    };

    fields.departureDate = place(fields.departureDate, previous);
    const departure = fields.departureDate.value ?? '';
    if (hasYear(departure)) {
      if (current !== null) current = Number(departure.slice(0, 4));
      previous = departure;
    }
    if (!fields.arrivalDate.edited && segment.arrivalOffset !== null && fields.arrivalDate.partial) {
      fields.arrivalDate = {
        ...fields.arrivalDate,
        // Until the year is known, count days on an ordinary year just to show the right day.
        value: hasYear(departure)
          ? addDays(departure, segment.arrivalOffset)
          : `-${addDays(`2001${fields.arrivalDate.partial.slice(1)}`, segment.arrivalOffset).slice(4)}`,
      };
    } else {
      fields.arrivalDate = place(fields.arrivalDate, departure);
    }
    return { ...segment, fields };
  });
  const next = { ...model, segments, year };
  return { ...next, needsYear: needsYear(next) };
}

/**
 * Gives year free dates their year from the weekday printed beside them: 30JAN SAT
 * can only be the next 30 January that falls on a Saturday. Used only when every
 * year free flight shows a weekday and the dates found lie within a year of each other,
 * so one misread weekday cannot split a trip across years.
 */
export function datesFromWeekdays(flights: RawSegment[], today: string): RawSegment[] {
  const open = flights.filter(({ fields }) => fields.departureDate.value !== null && !hasYear(fields.departureDate.value));
  if (open.length === 0 || open.some((flight) => flight.weekday === null)) return flights;
  const thisYear = Number(today.slice(0, 4));
  const earliest = addDays(today, -1);
  const found = new Map<RawSegment, string>();
  for (const flight of open) {
    const [month, day] = flight.fields.departureDate.value!.slice(-5).split('-').map(Number);
    const date = [thisYear, thisYear + 1, thisYear + 2]
      .map((year) => makeDate(year, month, day))
      .find((value): value is string => value !== null && value >= earliest && weekdayOf(value) === flight.weekday);
    if (!date) return flights;
    found.set(flight, date);
  }
  const sorted = [...found.values()].sort();
  if ((daysBetween(sorted[0], sorted[sorted.length - 1]) ?? Infinity) > 360) return flights;

  return flights.map((flight) => {
    const date = found.get(flight);
    if (!date) return flight;
    const fields = { ...flight.fields, departureDate: { ...flight.fields.departureDate, value: date, partial: date } };
    const arrival = fields.arrivalDate.value;
    if (arrival && !hasYear(arrival)) {
      const [month, day] = arrival.slice(-5).split('-').map(Number);
      const year = Number(date.slice(0, 4));
      const same = makeDate(year, month, day);
      const placed = same && same >= date ? same : makeDate(year + 1, month, day);
      if (placed) fields.arrivalDate = { ...fields.arrivalDate, value: placed, partial: placed };
    }
    return { ...flight, fields };
  });
}

/** The year that makes the first flight the next one on the calendar, counting from today. */
export function upcomingYear(model: ReviewModel, today: string): number | null {
  const first = model.segments.map(({ fields }) => fields.departureDate.partial).find((date) => date && !hasYear(date));
  if (!first) return null;
  const [month, day] = first.slice(-5).split('-').map(Number);
  const thisYear = Number(today.slice(0, 4));
  for (const year of [thisYear, thisYear + 1, thisYear + 2, thisYear + 3, thisYear + 4]) {
    const date = makeDate(year, month, day);
    if (date && date >= today) return year;
  }
  return null;
}

/** A year whose weekdays match the screenshot, or one printed on another flight. */
export function findYearHint(model: ReviewModel, today: string): number | null {
  const printed = model.segments.map((segment) => segment.fields.departureDate.value).find((date) => date !== null && hasYear(date));
  if (printed) return Number(printed.slice(0, 4));
  const thisYear = Number(today.slice(0, 4));
  for (const year of [thisYear, thisYear + 1, thisYear + 2]) {
    const dated = withYear(model, year).segments;
    const checks = dated
      .map((segment) => ({ expected: segment.weekday, date: segment.fields.departureDate.value ?? '' }))
      .filter((check) => check.expected !== null && hasYear(check.date));
    if (checks.length > 0 && checks[0].date >= today && checks.every((check) => weekdayOf(check.date) === check.expected)) return year;
  }
  return null;
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** A date that falls on a different weekday than the one printed was misread, or the year is wrong. */
export function weekdayProblem(segment: ReviewSegment): string | null {
  const { value, edited: confirmed } = segment.fields.departureDate;
  if (segment.weekday === null || confirmed || !value || !hasYear(value)) return null;
  const actual = weekdayOf(value);
  return actual === segment.weekday ? null
    : `The screenshot says ${WEEKDAYS[segment.weekday]}, but this date is a ${WEEKDAYS[actual!]}. Check the date and the year.`;
}

const edited = <T,>(field: ReviewField<T>, value: T | null): ReviewField<T> => ({
  source: field.source,
  partial: field.partial,
  value,
  confidence: value === null ? 'missing' : 'high',
  edited: true,
});

function updateSegment(model: ReviewModel, id: string, change: (segment: ReviewSegment) => ReviewSegment): ReviewModel {
  const next = { ...model, segments: model.segments.map((segment) => (segment.id === id ? change(segment) : segment)) };
  return { ...next, needsYear: needsYear(next) };
}

/** Stores a correction, or the value picked to settle a conflict. */
export function setSegmentField(model: ReviewModel, id: string, key: SegmentFieldKey, value: string): ReviewModel {
  const isYearFreeDate = (key === 'departureDate' || key === 'arrivalDate') && value !== '' && !hasYear(value);
  if (isYearFreeDate) {
    // Picked from two screenshots that show no year, so the travel year still applies to it.
    const next = updateSegment(model, id, (segment) => ({
      ...segment,
      fields: { ...segment.fields, [key]: { source: segment.fields[key].source, partial: value, value, confidence: 'high' } },
    }));
    return model.year === null ? next : withYear(next, model.year);
  }
  return updateSegment(model, id, (segment) => {
    const fields = { ...segment.fields, [key]: edited(segment.fields[key], value || null) };
    for (const end of ['origin', 'destination'] as const) {
      if (key !== `${end}Code`) continue;
      const airport = findAirport(value);
      if (airport) fields[`${end}City`] = edited(segment.fields[`${end}City`], airport.city);
    }
    const followsDeparture = key === 'departureDate' && segment.arrivalOffset !== null && !segment.fields.arrivalDate.edited;
    if (followsDeparture && hasYear(value)) {
      fields.arrivalDate = { ...fields.arrivalDate, value: addDays(value, segment.arrivalOffset!) };
    }
    return { ...segment, fields };
  });
}

/** Multi city trips: puts a flight under the previous flight's heading, or starts a new one. */
export function setSegmentJourney(model: ReviewModel, id: string, journeyStart: JourneyStart): ReviewModel {
  return updateSegment(model, id, (segment) => ({ ...segment, journeyStart }));
}

export function setSegmentDirection(model: ReviewModel, id: string, direction: Direction): ReviewModel {
  return regroup(updateSegment(model, id, (segment) => ({ ...segment, direction, directionConfidence: 'high' })));
}

/** Keeps departure flights ahead of return flights, then works the years out again. */
function regroup(model: ReviewModel): ReviewModel {
  const of = (direction: Direction) => model.segments.filter((segment) => segment.direction === direction);
  const ordered = { ...model, segments: [...of('departure'), ...of('return')] };
  return model.year === null ? ordered : withYear(ordered, model.year);
}

export function moveReviewSegment(model: ReviewModel, id: string, offset: -1 | 1): ReviewModel {
  const index = model.segments.findIndex((segment) => segment.id === id);
  const target = index + offset;
  if (index < 0 || !model.segments[target]) return model;
  const segments = [...model.segments];
  [segments[index], segments[target]] = [segments[target], segments[index]];
  // Moving past a flight of the other direction means joining that direction.
  const direction = model.segments[target].direction;
  segments[target] = { ...segments[target], direction, directionConfidence: 'high' };
  const next = { ...model, segments };
  return model.year === null ? next : withYear(next, model.year);
}

export function removeReviewSegment(model: ReviewModel, id: string): ReviewModel {
  const next = { ...model, segments: model.segments.filter((segment) => segment.id !== id) };
  return { ...next, needsYear: needsYear(next) };
}

export function addReviewSegment(model: ReviewModel, direction: Direction, id: string): ReviewModel {
  return regroup({
    ...model,
    segments: [...model.segments, {
      id, direction, directionConfidence: 'high', fields: emptyFields(), arrivalOffset: null, weekday: null,
      source: { imageId: '', imageName: '', text: '' },
    }],
  });
}

export function setScalar(model: ReviewModel, key: ScalarKey, value: string | number | boolean | null): ReviewModel {
  return { ...model, scalars: { ...model.scalars, [key]: edited(model.scalars[key], value) } };
}

export function updateCondition(model: ReviewModel, id: string, values: Partial<ReviewCondition>): ReviewModel {
  return { ...model, conditions: model.conditions.map((condition) => (condition.id === id ? { ...condition, ...values } : condition)) };
}

const allFields = (model: ReviewModel): ReviewField<string | number | boolean>[] => [
  ...model.segments.flatMap((segment) => Object.values(segment.fields) as ReviewField<string | number | boolean>[]),
  ...Object.values(model.scalars),
];

export function countFields(model: ReviewModel, confidence: Confidence): number {
  return allFields(model).filter((field) => field.confidence === confidence).length;
}

/** What must be settled before the form may be filled. */
export function findBlockers(model: ReviewModel): string[] {
  const blockers: string[] = [];
  if (model.needsYear) blockers.push('Choose the travel year.');
  const conflicts = allFields(model).filter((field) => field.conflict).length;
  if (conflicts > 0) blockers.push(`Settle ${conflicts} ${conflicts === 1 ? 'value' : 'values'} the screenshots disagree on.`);
  const wrongDays = model.segments.filter((segment) => weekdayProblem(segment) !== null).length;
  if (wrongDays > 0) blockers.push(`Check ${wrongDays} ${wrongDays === 1 ? 'date that does' : 'dates that do'} not match the weekday shown.`);
  if (model.sequenceNotes.length > 0 && !model.orderConfirmed) blockers.push('Confirm the flight order.');
  const kept = (id: string) => model.conditions.some((condition) => condition.include && condition.conditionId === id);
  if (kept('refundable') && kept('nonrefundable')) blockers.push('Keep either Refundable or Non-refundable.');
  if (kept('changeable') && kept('nonchangeable')) blockers.push('Keep either Changeable or Non-changeable.');
  return blockers;
}
