/**
 * The only place quotation text is produced. Manual entry and OCR both end here.
 */
import type {
  BoldStyle, CabinClass, FareOption, FlightSegment, OutputOptions, PassengerInfo, Quotation,
} from '../types/quotation';
import { baggageLines, isAllowanceEmpty, sameAllowance } from './baggageFormatter';
import { formatMoney } from './currencyFormatter';
import { formatQuotationDate } from './dateFormatter';
import { buildFareLines, farePayingCount, totalPassengers } from './fareCalculator';
import { buildRouteHeading, groupSegments } from './routeBuilder';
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

/** Splits free text into clean sentences, leaving out anything a quotation must not mention. */
export function noteLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => cleanText(line.replace(/^\s*[*•-]\s+/, '')))
    .filter((line) => line && !mentionsConnections(line))
    .map(ensureFullStop);
}

function formatFare(fare: FareOption, payingCount: number, bold: (text: string) => string): string[] {
  const payment = cleanText(fare.paymentDescription);
  return buildFareLines(fare, payingCount).map((line) => {
    const details = [
      line.kind === 'before' && 'Before discount',
      line.kind === 'after' && 'After discount',
      line.kind !== 'before' && payment,
      line.perPassenger !== null && `${formatMoney(line.perPassenger, fare.currency)} per pax`,
    ].filter(Boolean);
    const amount = bold(formatMoney(line.total, fare.currency));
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
    const lines = group.segments.map((segment) => formatSegment(segment, quotation.output)).filter(Boolean);
    if (lines.length > 0) blocks.push([bold(group.heading), ...lines]);
  }

  blocks.push(formatBaggage(quotation, bold));

  const priced = quotation.fares.filter((fare) => fare.regularTotal !== null || fare.discountedTotal !== null);
  const payingCount = farePayingCount(quotation.passengers);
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