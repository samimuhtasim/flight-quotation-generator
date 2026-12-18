/**
 * The only place quotation text is produced. Manual entry, scanning and pasted text all end here.
 */
import type {
  BoldStyle, CabinClass, FareOption, FlightSegment, OutputOptions, PassengerInfo, Quotation,
} from '../types/quotation';
import { baggageLines, isAllowanceEmpty, sameAllowance } from './baggageFormatter';
import { formatMoney } from './currencyFormatter';
import { formatQuotationDate, minutesBetween } from './dateFormatter';
import { buildFareLines, farePayingCount, totalPassengers, whole } from './fareCalculator';
import { buildRouteHeading, destinationLabel, groupSegments, originLabel } from './routeBuilder';
import { cleanText, ensureFullStop, mentionsConnections } from './textRules';
import { formatTime12 } from './timeFormatter';

const BOLD_MARKERS: Record<BoldStyle, string> = { markdown: '**', whatsapp: '*', none: '' };

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

function extraGroupLabel(label: string, count: number): string {
  const name = cleanText(label);
  return count > 1 && !/s$/i.test(name) ? `${count} ${name}s` : `${count} ${name}`;
}

export function buildPassengerLine(passengers: PassengerInfo, cabinClass: CabinClass): string {
  const override = cleanText(passengers.descriptionOverride);
  if (override) return override;

  const standard = [
    passengers.adults > 0 && plural(passengers.adults, 'Adult', 'Adults'),
    passengers.children > 0 && plural(passengers.children, 'Child', 'Children'),
    passengers.infants > 0 && plural(passengers.infants, 'Infant', 'Infants'),
  ].filter(Boolean) as string[];
  const extras = passengers.extraGroups
    .filter((group) => group.count > 0 && group.label.trim())
    .map((group) => extraGroupLabel(group.label, group.count));

  const parts: string[] = [];
  if (cabinClass !== 'Economy') parts.push(`${cabinClass} Class`);
  if (extras.length > 0) parts.push(plural(totalPassengers(passengers), 'Passenger', 'Passengers'));
  const people = [...standard, ...extras].join(', ');
  if (people) parts.push(people);
  // A cabin class on its own still tells the customer something true.
  return parts.join(' | ');
}

export function resolveAirlines(quotation: Quotation): string[] {
  const listed = quotation.airlines.map(cleanText).filter(Boolean);
  if (listed.length > 0) return [...new Set(listed)];
  const flown = groupSegments(quotation).flatMap((group) => group.segments.map((segment) => cleanText(segment.airline)));
  return [...new Set(flown.filter(Boolean))];
}

function joinNames(names: string[]): string {
  if (names.length < 2) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

const terminalText = (terminal: string) => {
  const name = cleanText(terminal).replace(/^terminal\s*/i, '');
  return name ? ` (Terminal ${name})` : '';
};

/** One flight, one sentence, using only the details that were supplied. */
export function formatSegment(segment: FlightSegment, options: OutputOptions): string {
  const origin = cleanText(segment.originCity) || segment.originCode.trim().toUpperCase();
  const destination = cleanText(segment.destinationCity) || segment.destinationCode.trim().toUpperCase();
  const departureDate = formatQuotationDate(segment.departureDate, options.showYear);
  const departureTime = formatTime12(segment.departureTime);
  const arrivalTime = formatTime12(segment.arrivalTime);
  const landsAnotherDay = segment.arrivalDate !== '' && segment.arrivalDate !== segment.departureDate;
  const arrivalDate = landsAnotherDay ? formatQuotationDate(segment.arrivalDate, options.showYear) : '';

  let leaving = '';
  if (origin || departureDate || departureTime) {
    leaving = [
      departureDate ? `${departureDate} departure` : 'Departure',
      origin && `from ${origin}${options.showTerminals ? terminalText(segment.departureTerminal) : ''}`,
      departureTime && `at ${departureTime}`,
    ].filter(Boolean).join(' ');
  }
  let landing = '';
  if (destination || arrivalTime || arrivalDate) {
    landing = [
      leaving ? 'landing' : 'Landing',
      destination && `in ${destination}${options.showTerminals ? terminalText(segment.arrivalTerminal) : ''}`,
      arrivalDate && `on ${arrivalDate}`,
      arrivalTime && `at ${arrivalTime}`,
    ].filter(Boolean).join(' ');
  }
  const sentence = [leaving, landing].filter(Boolean).join(' - ');
  const flightNumber = cleanText(segment.flightNumber).toUpperCase();
  return sentence && options.showFlightNumbers && flightNumber ? `${sentence} (${flightNumber})` : sentence;
}

/** "4 hours 25 minutes", "1 day 2 hours", "45 minutes". */
export function formatDuration(total: number): string {
  const days = Math.floor(total / 1440);
  const hours = Math.floor((total % 1440) / 60);
  const minutes = total % 60;
  return [
    days > 0 && plural(days, 'day', 'days'),
    hours > 0 && plural(hours, 'hour', 'hours'),
    minutes > 0 && plural(minutes, 'minute', 'minutes'),
  ].filter(Boolean).join(' ');
}

/**
 * "Transit in Addis Ababa for 4 hours 25 minutes", between two flights that meet at
 * the same airport. Worked out from the landing and the next departure, both local
 * times at that airport, so nothing is guessed. Empty when either time is missing.
 */
export function transitLine(previous: FlightSegment, next: FlightSegment): string {
  const airport = destinationLabel(previous);
  if (!airport || airport !== originLabel(next)) return '';
  const wait = minutesBetween(previous.arrivalDate || previous.departureDate, previous.arrivalTime, next.departureDate, next.departureTime);
  if (wait === null || wait <= 0) return '';
  const place = cleanText(previous.destinationCity) || cleanText(next.originCity) || airport;
  return `Transit in ${place} for ${formatDuration(wait)}`;
}

/** The flight lines of one heading, with transit lines between connecting flights. */
function flightLines(segments: FlightSegment[], options: OutputOptions): string[] {
  const lines: string[] = [];
  segments.forEach((segment, index) => {
    const line = formatSegment(segment, options);
    if (!line) return;
    const transit = index > 0 && options.showTransits ? transitLine(segments[index - 1], segment) : '';
    if (transit) lines.push(transit);
    lines.push(line);
  });
  return lines;
}

/** Splits free text into clean sentences, leaving out anything a quotation must not mention. */
export function noteLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => cleanText(line.replace(/^\s*[*•-]\s+/, '')))
    .filter((line) => line && !mentionsConnections(line))
    .map(ensureFullStop);
}

/** Prices are always whole units in a quotation. */
function formatFare(fare: FareOption, payingCount: number, bold: (text: string) => string): string[] {
  const payment = cleanText(fare.paymentDescription);
  return buildFareLines(fare, payingCount).map((line) => {
    const details = [
      line.kind === 'before' && 'Before discount',
      line.kind === 'after' && 'After discount',
      line.kind !== 'before' && payment,
      line.perPassenger !== null && `${formatMoney(whole(line.perPassenger), fare.currency)} per pax`,
    ].filter(Boolean);
    const amount = bold(formatMoney(whole(line.total), fare.currency));
    return details.length > 0 ? `${amount} (${details.join(' | ')})` : amount;
  });
}

export function fareLabel(fare: FareOption, index: number, fareCount: number): string {
  return cleanText(fare.label) || (fareCount > 1 ? `Option ${index + 1}` : '');
}

export function formatQuotation(quotation: Quotation, boldStyle: BoldStyle): string {
  const marker = BOLD_MARKERS[boldStyle];
  const bold = (text: string) => (text ? `${marker}${text}${marker}` : '');
  const blocks: string[][] = [];

  blocks.push([
    bold(buildRouteHeading(quotation)),
    bold(joinNames(resolveAirlines(quotation))),
    buildPassengerLine(quotation.passengers, quotation.cabinClass),
  ]);

  for (const group of groupSegments(quotation)) {
    const lines = flightLines(group.segments, quotation.output);
    if (lines.length > 0) blocks.push([bold(group.heading), ...lines]);
  }

  blocks.push(formatBaggage(quotation, bold));

  const payingCount = farePayingCount(quotation.passengers);
  const priced = quotation.fares.filter((fare) => buildFareLines(fare, payingCount).length > 0);
  priced.forEach((fare, index) => {
    blocks.push([
      bold(fareLabel(fare, index, priced.length)),
      ...formatFare(fare, payingCount, bold),
      ...noteLines(fare.conditions).map((line) => `* ${line}`),
    ]);
  });

  const notes = [
    ...quotation.conditions.filter((condition) => condition.enabled).flatMap((condition) => noteLines(condition.text)),
    ...quotation.customNotes.flatMap((note) => noteLines(note.text)),
  ];
  if (notes.length > 0) blocks.push([bold('Please note:'), ...notes.map((line) => `* ${line}`)]);

  return blocks
    .map((lines) => lines.filter(Boolean).join('\n'))
    .filter(Boolean)
    .join('\n\n');
}

function formatBaggage(quotation: Quotation, bold: (text: string) => string): string[] {
  const { baggage, tripType, output } = quotation;
  const departure = baggageLines(baggage.departure, output.checkedBaggageFirst);
  const oneAllowance = tripType === 'one-way' || tripType === 'multi-city' || baggage.sameBothWays
    || (!isAllowanceEmpty(baggage.departure) && sameAllowance(baggage.departure, baggage.return));
  if (oneAllowance) return departure.length > 0 ? [bold('Baggage Allowance:'), ...departure] : [];

  const back = baggageLines(baggage.return, output.checkedBaggageFirst);
  if (departure.length === 0 && back.length === 0) return [];
  return [
    bold('Baggage Allowance:'),
    ...(departure.length > 0 ? ['Departure Flight:', ...departure] : []),
    ...(back.length > 0 ? ['Return Flight:', ...back] : []),
  ];
}