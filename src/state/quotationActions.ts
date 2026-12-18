/** Pure updates to a quotation. The form components call these and nothing else. */
import type {
  BaggageItem, ConditionId, Direction, FareOption, FlightSegment, PassengerInfo, Quotation, TripType,
} from '../types/quotation';
import { createSegment } from '../lib/quotationFactory';

export type Updater = (quotation: Quotation) => Quotation;

export const patch = (values: Partial<Quotation>): Updater => (quotation) => ({ ...quotation, ...values });

export const patchPassengers = (values: Partial<PassengerInfo>): Updater => (quotation) => ({
  ...quotation, passengers: { ...quotation.passengers, ...values },
});

export const setTripType = (tripType: TripType): Updater => (quotation) => {
  const twoWay = tripType === 'round-trip' || tripType === 'open-jaw';
  const hasReturn = quotation.segments.some((segment) => segment.direction === 'return');
  const segments = twoWay && !hasReturn ? [...quotation.segments, createSegment('return')] : quotation.segments;
  return { ...quotation, tripType, segments };
};

/** Adds a flight after the last one in its direction, carrying the airline and airport forward. */
export const addSegment = (direction: Direction): Updater => (quotation) => {
  const sameDirection = quotation.tripType === 'multi-city'
    ? quotation.segments
    : quotation.segments.filter((segment) => segment.direction === direction);
  const last = sameDirection[sameDirection.length - 1];
  const segment = createSegment(direction, last && {
    airline: last.airline,
    originCity: last.destinationCity,
    originCode: last.destinationCode,
  });
  return insertAfter(quotation, last?.id, segment);
};

function insertAfter(quotation: Quotation, id: string | undefined, segment: FlightSegment): Quotation {
  const index = quotation.segments.findIndex((item) => item.id === id);
  const at = index === -1 ? quotation.segments.length : index + 1;
  return { ...quotation, segments: [...quotation.segments.slice(0, at), segment, ...quotation.segments.slice(at)] };
}

export const updateSegment = (id: string, values: Partial<FlightSegment>): Updater => (quotation) => ({
  ...quotation,
  segments: quotation.segments.map((segment) => (segment.id === id ? { ...segment, ...values } : segment)),
});

export const removeSegment = (id: string): Updater => (quotation) => ({
  ...quotation, segments: quotation.segments.filter((segment) => segment.id !== id),
});

export const duplicateSegment = (id: string): Updater => (quotation) => {
  const source = quotation.segments.find((segment) => segment.id === id);
  if (!source) return quotation;
  return insertAfter(quotation, id, createSegment(source.direction, { ...source, id: createSegment(source.direction).id }));
};

/** Swaps a flight with its neighbour, staying inside its own direction. */
export const moveSegment = (id: string, offset: -1 | 1): Updater => (quotation) => {
  const { segments, tripType } = quotation;
  const index = segments.findIndex((segment) => segment.id === id);
  if (index === -1) return quotation;
  let target = index + offset;
  while (tripType !== 'multi-city' && segments[target] && segments[target].direction !== segments[index].direction) target += offset;
  if (!segments[target]) return quotation;
  const next = [...segments];
  [next[index], next[target]] = [next[target], next[index]];
  return { ...quotation, segments: next };
};

/** Orders flights by departure. Flights without a date keep their place at the end. */
export const sortSegments: Updater = (quotation) => {
  const key = (segment: FlightSegment) => (segment.departureDate ? `${segment.departureDate} ${segment.departureTime || '99'}` : '9999');
  const sorted = quotation.segments
    .map((segment, index) => ({ segment, index }))
    .sort((a, b) => key(a.segment).localeCompare(key(b.segment)) || a.index - b.index)
    .map((entry) => entry.segment);
  return { ...quotation, segments: sorted };
};

/** Fills the return with the departure route reversed. Dates and times stay blank. */
export const mirrorReturn: Updater = (quotation) => {
  const outbound = quotation.segments.filter((segment) => segment.direction === 'departure');
  const back = [...outbound].reverse().map((segment) => createSegment('return', {
    airline: segment.airline,
    originCity: segment.destinationCity,
    originCode: segment.destinationCode,
    destinationCity: segment.originCity,
    destinationCode: segment.originCode,
  }));
  return { ...quotation, segments: [...quotation.segments.filter((segment) => segment.direction === 'departure'), ...back] };
};

export const updateBaggage = (direction: Direction, kind: 'cabin' | 'checked', values: Partial<BaggageItem>): Updater =>
  (quotation) => {
    const { baggage } = quotation;
    const next = { ...baggage[direction], [kind]: { ...baggage[direction][kind], ...values } };
    return {
      ...quotation,
      baggage: baggage.sameBothWays
        ? { ...baggage, departure: next, return: structuredClone(next) }
        : { ...baggage, [direction]: next },
    };
  };

/** Turning this on copies the departure allowance to the return. */
export const setSameBaggage = (same: boolean): Updater => (quotation) => ({
  ...quotation,
  baggage: same
    ? { ...quotation.baggage, sameBothWays: true, return: structuredClone(quotation.baggage.departure) }
    : { ...quotation.baggage, sameBothWays: false },
});

export const updateFare = (id: string, values: Partial<FareOption>): Updater => (quotation) => ({
  ...quotation, fares: quotation.fares.map((fare) => (fare.id === id ? { ...fare, ...values } : fare)),
});

const OPPOSITES: Partial<Record<ConditionId, ConditionId>> = {
  refundable: 'nonrefundable',
  nonrefundable: 'refundable',
  changeable: 'nonchangeable',
  nonchangeable: 'changeable',
};

/** Selecting a condition clears the one that contradicts it. */
export const toggleCondition = (id: ConditionId, enabled: boolean): Updater => (quotation) => ({
  ...quotation,
  conditions: quotation.conditions.map((condition) => {
    if (condition.id === id) return { ...condition, enabled };
    return enabled && condition.id === OPPOSITES[id] ? { ...condition, enabled: false } : condition;
  }),
});

export const setConditionText = (id: ConditionId, text: string): Updater => (quotation) => ({
  ...quotation, conditions: quotation.conditions.map((condition) => (condition.id === id ? { ...condition, text } : condition)),
});