/**
 * Carries a confirmed review into the shared quotation form.
 *
 * This is the only bridge between OCR and the form. It returns a normal
 * Quotation, so everything after this point is identical to manual entry.
 */
import { isAllowanceEmpty, sameAllowance } from '../lib/baggageFormatter';
import { fareHasContent, perPassengerFare } from '../lib/fareCalculator';
import { createId, createSegment, isSegmentBlank } from '../lib/quotationFactory';
import { splitJourneys } from '../lib/routeBuilder';
import { hasContent } from '../lib/validationEngine';
import type { BaggageItem, CabinClass, Direction, FareOption, FlightSegment, Quotation } from '../types/quotation';
import { SEGMENT_FIELDS, type ReviewModel, type ScalarKey, type SegmentFieldKey } from '../types/ocr';

type Value = string | number | boolean;

interface ScalarBinding {
  label: string;
  /** Current form value, or null when the form has nothing there yet. */
  get(quotation: Quotation): Value | null;
  set(quotation: Quotation, value: Value): Quotation;
}

const fareField = (label: string, key: keyof FareOption): ScalarBinding => ({
  label,
  get: (quotation) => (quotation.fares[0]?.[key] as Value | null) ?? null,
  set: (quotation, value) => ({
    ...quotation,
    fares: quotation.fares.map((fare, index) => {
      if (index !== 0) return fare;
      // A price read from a screenshot is used as it is, not worked out from base fare and tax.
      const next = { ...fare, [key]: value } as FareOption;
      return key === 'currency' ? next : { ...next, breakdown: null };
    }),
  }),
});

const countField = (label: string, key: 'adults' | 'children' | 'infants'): ScalarBinding => ({
  label,
  get: (quotation) => quotation.passengers[key] || null,
  set: (quotation, value) => ({ ...quotation, passengers: { ...quotation.passengers, [key]: Number(value) } }),
});

const bagField = (label: string, direction: Direction, kind: 'cabin' | 'checked', key: 'weightKg' | 'pieces'): ScalarBinding => ({
  label,
  get: ({ baggage }) => baggage[baggage.sameBothWays ? 'departure' : direction][kind][key],
  set: (quotation, value) => {
    const { baggage } = quotation;
    // A scanned allowance decides its own concept: pieces mean the piece concept, a weight alone the weight concept.
    const { concept: _decidedByTheScan, ...item } = baggage[direction][kind];
    return {
      ...quotation,
      baggage: { ...baggage, [direction]: { ...baggage[direction], [kind]: { ...item, [key]: value } } },
    };
  },
});

const hasFare = (quotation: Quotation) => quotation.fares.some(fareHasContent);
const hasBaggage = ({ baggage }: Quotation) => !isAllowanceEmpty(baggage.departure) || !isAllowanceEmpty(baggage.return);

export const SCALAR_FORM: Record<ScalarKey, ScalarBinding> = {
  cabinClass: {
    label: 'Cabin class',
    // Economy is only a starting value until the form has something in it.
    get: (quotation) => (quotation.cabinClass !== 'Economy' || hasContent(quotation) ? quotation.cabinClass : null),
    set: (quotation, value) => ({ ...quotation, cabinClass: value as CabinClass }),
  },
  adults: countField('Adults', 'adults'),
  children: countField('Children', 'children'),
  infants: countField('Infants', 'infants'),
  departureCabinPieces: bagField('Departure cabin pieces', 'departure', 'cabin', 'pieces'),
  departureCabinWeight: bagField('Departure cabin weight (Kg)', 'departure', 'cabin', 'weightKg'),
  departureCheckedPieces: bagField('Departure checked pieces', 'departure', 'checked', 'pieces'),
  departureCheckedWeight: bagField('Departure checked weight (Kg)', 'departure', 'checked', 'weightKg'),
  returnCabinPieces: bagField('Return cabin pieces', 'return', 'cabin', 'pieces'),
  returnCabinWeight: bagField('Return cabin weight (Kg)', 'return', 'cabin', 'weightKg'),
  returnCheckedPieces: bagField('Return checked pieces', 'return', 'checked', 'pieces'),
  returnCheckedWeight: bagField('Return checked weight (Kg)', 'return', 'checked', 'weightKg'),
  baggagePerPassenger: {
    label: 'Baggage is per passenger',
    get: (quotation) => (hasBaggage(quotation) ? quotation.baggage.departure.checked.perPassenger : null),
    set: (quotation, value) => {
      const mark = (item: BaggageItem) => ({ ...item, perPassenger: value === true });
      const both = (direction: Direction) => ({
        cabin: mark(quotation.baggage[direction].cabin), checked: mark(quotation.baggage[direction].checked),
      });
      return { ...quotation, baggage: { ...quotation.baggage, departure: both('departure'), return: both('return') } };
    },
  },
  currency: {
    ...fareField('Currency', 'currency'),
    get: (quotation) => (hasFare(quotation) ? quotation.fares[0].currency : null),
  },
  regularTotal: fareField('Regular fare (total)', 'regularTotal'),
  discountedTotal: fareField('Discounted fare (total)', 'discountedTotal'),
  regularPerPassenger: fareField('Regular fare per passenger', 'regularPerPassengerOverride'),
  discountedPerPassenger: fareField('Discounted fare per passenger', 'discountedPerPassengerOverride'),
};

const SCALARS = Object.entries(SCALAR_FORM) as [ScalarKey, ScalarBinding][];

/** A printed per passenger fare is kept only when it differs from the worked out one. */
function isRedundantPerPassenger(model: ReviewModel, key: ScalarKey): boolean {
  const totalKey = key === 'regularPerPassenger' ? 'regularTotal' : key === 'discountedPerPassenger' ? 'discountedTotal' : null;
  if (!totalKey) return false;
  const total = model.scalars[totalKey].value;
  const payers = Number(model.scalars.adults.value ?? 0) + Number(model.scalars.children.value ?? 0);
  return typeof total !== 'number' || payers < 1 || perPassengerFare(total, payers) === model.scalars[key].value;
}

export interface Overwrite {
  key: ScalarKey;
  label: string;
  current: Value;
  scanned: Value;
}

/** Form values the scan would change. The user decides on each one. */
export function findOverwrites(quotation: Quotation, model: ReviewModel): Overwrite[] {
  return SCALARS.flatMap(([key, binding]) => {
    const scanned = model.scalars[key].value;
    const current = binding.get(quotation);
    if (scanned === null || current === null || current === scanned || isRedundantPerPassenger(model, key)) return [];
    return [{ key, label: binding.label, current, scanned }];
  });
}

export type FlightChoice = 'replace' | 'append' | 'keep';

export interface ApplyChoices {
  flights: FlightChoice;
  /** Form values to leave alone. */
  keep: Set<ScalarKey>;
}

export const existingFlights = (quotation: Quotation): FlightSegment[] =>
  quotation.segments.filter((segment) => !isSegmentBlank(segment));

function toFormSegments(model: ReviewModel): FlightSegment[] {
  return model.segments.map((segment) => createSegment(segment.direction, {
    ...Object.fromEntries(SEGMENT_FIELDS.map((key: SegmentFieldKey) => [key, segment.fields[key].value ?? ''])),
    journeyStart: segment.journeyStart ?? 'auto',
  }));
}

/**
 * For multi city trips: which numbered flight of the quotation each reviewed flight
 * is printed under. Connections share a number, as they do in the quotation.
 */
export function journeyNumbers(model: ReviewModel): number[] {
  const numbers: number[] = [];
  splitJourneys(toFormSegments(model)).forEach((journey, index) => journey.forEach(() => numbers.push(index + 1)));
  return numbers;
}

/** True when the form already holds exactly the scanned flights, so there is nothing to ask. */
export function flightsMatch(quotation: Quotation, model: ReviewModel): boolean {
  const key = (segments: FlightSegment[]) => JSON.stringify(segments.map((segment) =>
    [segment.direction, ...SEGMENT_FIELDS.map((field) => segment[field])]));
  return key(existingFlights(quotation)) === key(toFormSegments(model));
}

export function applyReview(quotation: Quotation, model: ReviewModel, choices: ApplyChoices): Quotation {
  let next = quotation;

  if (model.segments.length > 0 && choices.flights !== 'keep') {
    const kept = choices.flights === 'append' ? existingFlights(quotation) : [];
    const segments = [...kept, ...toFormSegments(model)];
    const hasReturn = segments.some((segment) => segment.direction === 'return');
    next = {
      ...next,
      segments,
      tripType: choices.flights === 'append'
        ? (hasReturn && next.tripType === 'one-way' ? 'round-trip' : next.tripType)
        : model.tripType.value ?? next.tripType,
      // The airline line follows the flights unless the user listed airlines for flights they kept.
      airlines: choices.flights === 'append' ? next.airlines : model.pageAirline ? [model.pageAirline] : [],
      routeHeadingOverride: choices.flights === 'append' ? next.routeHeadingOverride : '',
    };
  }

  const scansBaggage = SCALARS.some(([key]) => /^(departure|return)C/.test(key) && model.scalars[key].value !== null && !choices.keep.has(key));
  if (scansBaggage) {
    // Split the two directions so each can be filled on its own.
    const { baggage } = next;
    next = {
      ...next,
      baggage: { ...baggage, sameBothWays: false, return: structuredClone(baggage.sameBothWays ? baggage.departure : baggage.return) },
    };
  }
  for (const [key, binding] of SCALARS) {
    const { value } = model.scalars[key];
    if (value === null || choices.keep.has(key) || isRedundantPerPassenger(model, key)) continue;
    next = binding.set(next, value);
  }
  if (scansBaggage) {
    const { baggage, tripType } = next;
    const oneAllowance = tripType === 'one-way' || tripType === 'multi-city';
    next = {
      ...next,
      baggage: {
        ...baggage,
        sameBothWays: oneAllowance || (!isAllowanceEmpty(baggage.departure) && sameAllowance(baggage.departure, baggage.return)),
        return: oneAllowance ? structuredClone(baggage.departure) : baggage.return,
      },
    };
  }
  return applyConditions(next, model);
}

function applyConditions(quotation: Quotation, model: ReviewModel): Quotation {
  const used = new Set<string>();
  let { conditions, customNotes } = quotation;
  for (const found of model.conditions.filter((condition) => condition.include && condition.text.trim())) {
    if (found.conditionId !== 'custom' && !used.has(found.conditionId)) {
      used.add(found.conditionId);
      conditions = conditions.map((condition) => (condition.id === found.conditionId ? { ...condition, enabled: true, text: found.text } : condition));
    } else if (!customNotes.some((note) => note.text === found.text)) {
      customNotes = [...customNotes, { id: createId('note'), text: found.text }];
    }
  }
  return { ...quotation, conditions, customNotes };
}

export interface Correction {
  label: string;
  scanned: string;
  corrected: string;
}

const SEGMENT_LABELS: Record<SegmentFieldKey, string> = {
  airline: 'airline', flightNumber: 'flight number',
  originCode: 'origin code', originCity: 'origin city', departureDate: 'departure date', departureTime: 'departure time', departureTerminal: 'departure terminal',
  destinationCode: 'destination code', destinationCity: 'destination city', arrivalDate: 'arrival date', arrivalTime: 'arrival time', arrivalTerminal: 'arrival terminal',
};

/** Differences between what the scan filled in and what the form holds now. */
export function listCorrections(populated: Quotation, current: Quotation): Correction[] {
  const show = (value: Value | null) => (value === null || value === '' ? 'empty' : String(value));
  const corrections: Correction[] = [];
  populated.segments.forEach((before, index) => {
    const after = current.segments.find((segment) => segment.id === before.id);
    const name = `Flight ${index + 1}`;
    if (!after) {
      corrections.push({ label: name, scanned: `${before.originCode} to ${before.destinationCode}`, corrected: 'removed' });
      return;
    }
    for (const key of SEGMENT_FIELDS) {
      if (before[key] !== after[key]) corrections.push({ label: `${name} ${SEGMENT_LABELS[key]}`, scanned: show(before[key]), corrected: show(after[key]) });
    }
  });
  const added = current.segments.filter((segment) => !isSegmentBlank(segment) && !populated.segments.some((before) => before.id === segment.id));
  added.forEach((segment) => corrections.push({ label: 'Flight added', scanned: 'empty', corrected: `${segment.originCode} to ${segment.destinationCode}` }));
  for (const [, binding] of SCALARS) {
    const [before, after] = [binding.get(populated), binding.get(current)];
    if (before !== after) corrections.push({ label: binding.label, scanned: show(before), corrected: show(after) });
  }
  return corrections;
}
