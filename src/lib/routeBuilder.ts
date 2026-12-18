import type { FlightSegment, Quotation } from '../types/quotation';
import { minutesBetween } from './dateFormatter';
import { normalizeRouteHeading } from './textRules';

const DAY_MINUTES = 24 * 60;

/** Airport code when known, otherwise the city, so the heading never invents a code. */
export const originLabel = (segment?: FlightSegment): string =>
  segment ? segment.originCode.trim().toUpperCase() || segment.originCity.trim() : '';
export const destinationLabel = (segment?: FlightSegment): string =>
  segment ? segment.destinationCode.trim().toUpperCase() || segment.destinationCity.trim() : '';

/** True when `next` is an onward flight of the same journey as `previous`. */
export function continuesJourney(previous: FlightSegment, next: FlightSegment): boolean {
  if (next.journeyStart === 'new') return false;
  if (next.journeyStart === 'same') return true;
  if (destinationLabel(previous) !== originLabel(next)) return false;
  const wait = minutesBetween(previous.arrivalDate, previous.arrivalTime, next.departureDate, next.departureTime);
  return wait !== null && wait >= 0 && wait < DAY_MINUTES;
}

/** Splits an ordered list of flights into journeys. */
export function splitJourneys(segments: FlightSegment[]): FlightSegment[][] {
  const journeys: FlightSegment[][] = [];
  segments.forEach((segment, index) => {
    if (index > 0 && continuesJourney(segments[index - 1], segment)) journeys[journeys.length - 1].push(segment);
    else journeys.push([segment]);
  });
  return journeys;
}

export interface SegmentGroup {
  heading: string;
  segments: FlightSegment[];
}

/** The flights a quotation shows, grouped the way they are printed. */
export function groupSegments(quotation: Pick<Quotation, 'tripType' | 'segments'>): SegmentGroup[] {
  const { tripType, segments } = quotation;
  if (tripType === 'multi-city') {
    const journeys = splitJourneys(segments);
    return journeys.map((journey, index) => ({ heading: `Flight ${index + 1}`, segments: journey }));
  }
  const groups: SegmentGroup[] = [
    { heading: 'Departure Flight', segments: segments.filter((segment) => segment.direction === 'departure') },
  ];
  if (tripType !== 'one-way') {
    groups.push({ heading: 'Return Flight', segments: segments.filter((segment) => segment.direction === 'return') });
  }
  return groups.filter((group) => group.segments.length > 0);
}

/**
 * Joins the end points of each journey. Connection airports never appear.
 * DAC to KUL and KUL to DAC gives "DAC - KUL - DAC".
 * DAC to MAN and LHR to DAC gives "DAC - MAN / LHR - DAC".
 */
export function buildAutoRoute(quotation: Pick<Quotation, 'tripType' | 'segments'>): string {
  const journeys = groupSegments(quotation)
    .map((group) => ({
      from: originLabel(group.segments[0]),
      to: destinationLabel(group.segments[group.segments.length - 1]),
    }))
    .filter((journey) => journey.from || journey.to);

  const parts: string[][] = [];
  for (const { from, to } of journeys) {
    const open = parts[parts.length - 1];
    if (open && from && open[open.length - 1] === from) {
      if (to) open.push(to);
    } else {
      parts.push([from, to].filter(Boolean));
    }
  }
  return parts.map((part) => part.join(' - ')).join(' / ');
}

export function buildRouteHeading(quotation: Quotation): string {
  return normalizeRouteHeading(quotation.routeHeadingOverride) || normalizeRouteHeading(buildAutoRoute(quotation));
}