/**
 * Carries corrections over when more screenshots are added to a review.
 *
 * `base` is the review as it was first read, `current` is that review with the
 * user's corrections, and `fresh` is the reading of the new set of screenshots.
 * A correction always wins. Where a new screenshot says something else, the
 * field is flagged and the new value is offered, never applied.
 */
import type { ReviewField, ReviewModel, ReviewSegment, ScalarKey, SegmentFieldKey } from '../types/ocr';
import { needsYear, withYear } from './reviewModel';

const origin = (segment: ReviewSegment) => `${segment.source.imageId}|${segment.source.text}`;

function keepCorrection<T extends string | number | boolean>(
  before: ReviewField<T>, corrected: ReviewField<T>, fresh: ReviewField<T>,
): ReviewField<T> {
  if (!corrected.edited) return fresh;
  const reading = fresh.value;
  const isNews = reading !== null && reading !== corrected.value && reading !== before.value;
  if (!isNews) return corrected;
  return {
    ...corrected,
    confidence: 'review',
    source: fresh.source,
    note: 'You corrected this, and a newly added screenshot shows something else.',
    suggestion: { value: reading, label: `Use ${String(reading)}` },
  };
}

function mergeSegment(before: ReviewSegment | undefined, corrected: ReviewSegment, fresh: ReviewSegment): ReviewSegment {
  const fields = { ...fresh.fields };
  for (const key of Object.keys(fields) as SegmentFieldKey[]) {
    fields[key] = keepCorrection(before?.fields[key] ?? fresh.fields[key], corrected.fields[key], fresh.fields[key]);
  }
  const movedByHand = before !== undefined && before.direction !== corrected.direction;
  return {
    ...fresh,
    id: corrected.id,
    fields,
    direction: movedByHand ? corrected.direction : fresh.direction,
    directionConfidence: movedByHand ? 'high' : fresh.directionConfidence,
  };
}

export function mergeReview(base: ReviewModel, current: ReviewModel, fresh: ReviewModel): ReviewModel {
  const corrected = new Map(current.segments.map((segment) => [origin(segment), segment]));
  const before = new Map(base.segments.map((segment) => [origin(segment), segment]));
  const isRemoved = (segment: ReviewSegment) => before.has(origin(segment)) && !corrected.has(origin(segment));

  const readings = fresh.segments
    .filter((segment) => !isRemoved(segment))
    .map((segment) => {
      const mine = corrected.get(origin(segment));
      return mine ? mergeSegment(before.get(origin(segment)), mine, segment) : segment;
    });
  const addedByHand = current.segments.filter((segment) => segment.source.imageId === '');
  const all = [...readings, ...addedByHand];
  const segments = [...all.filter((segment) => segment.direction === 'departure'), ...all.filter((segment) => segment.direction === 'return')];

  const scalars = { ...fresh.scalars };
  for (const key of Object.keys(scalars) as ScalarKey[]) {
    scalars[key] = keepCorrection(base.scalars[key], current.scalars[key], fresh.scalars[key]);
  }

  const conditions = fresh.conditions.map((condition) => {
    const first = base.conditions.find((item) => item.conditionId === condition.conditionId && item.text === condition.text);
    const mine = first && current.conditions.find((item) => item.id === first.id);
    return mine ? { ...condition, id: mine.id, include: mine.include, text: mine.text } : condition;
  });

  const sameFlights = segments.length === current.segments.length;
  const merged: ReviewModel = {
    ...fresh,
    segments,
    scalars,
    conditions,
    tripType: current.tripType.edited ? current.tripType : fresh.tripType,
    orderConfirmed: sameFlights && current.orderConfirmed,
    // Flights moved or added by hand sit where the new reading puts them, so ask again.
    sequenceNotes: !sameFlights && fresh.sequenceNotes.length === 0 && (current.orderConfirmed || addedByHand.length > 0)
      ? ['Flights were added after you checked the order.']
      : fresh.sequenceNotes,
  };
  // A year picked by hand stays. A year worked out automatically is worked out again.
  const picked = current.year !== base.year ? current.year : null;
  const dated = picked === null ? merged : withYear(merged, picked);
  return { ...dated, needsYear: needsYear(dated) };
}

/** True when the user has changed anything since the screenshots were read. */
export function hasCorrections(base: ReviewModel, current: ReviewModel): boolean {
  return JSON.stringify(base) !== JSON.stringify(current);
}
