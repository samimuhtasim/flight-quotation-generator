/**
 * Points out gaps and contradictions. Nothing here blocks the preview: warnings
 * are gaps to know about, errors are details that contradict each other.
 */
import type { FlightSegment, FormSection, Quotation, Severity, ValidationIssue } from '../types/quotation';
import { checkedConcept, isAllowanceEmpty, MAX_PIECE_KG } from './baggageFormatter';
import { conditionDefinition } from './conditions';
import { formatMoney } from './currencyFormatter';
import { daysBetween, minutesBetween } from './dateFormatter';
import { evaluateAmount, fareHasContent, farePayingCount, farePrices, perPassengerFare, totalPassengers } from './fareCalculator';
import { resolveAirlines } from './quotationFormatter';
import { isSegmentBlank } from './quotationFactory';
import { buildAutoRoute, destinationLabel, groupSegments, originLabel } from './routeBuilder';
import { findFormattingViolations, mentionsConnections } from './textRules';

export function hasContent(quotation: Quotation): boolean {
  return quotation.segments.some((segment) => !isSegmentBlank(segment))
    || quotation.fares.some(fareHasContent)
    || totalPassengers(quotation.passengers) > 0
    || quotation.airlines.length > 0
    || quotation.customNotes.some((note) => note.text.trim() !== '')
    || !isAllowanceEmpty(quotation.baggage.departure)
    || !isAllowanceEmpty(quotation.baggage.return);
}

function validateSegment(segment: FlightSegment, label: string, today: string, add: Reporter) {
  const missing = [
    !segment.originCity && !segment.originCode && 'origin',
    !segment.destinationCity && !segment.destinationCode && 'destination',
    !segment.departureDate && 'departure date',
    !segment.departureTime && 'departure time',
    !segment.arrivalDate && 'arrival date',
    !segment.arrivalTime && 'arrival time',
  ].filter(Boolean);
  if (missing.length > 0) add('missing', 'warning', `${label}: add the ${missing.join(', ')}.`);

  for (const [code, end] of [[segment.originCode, 'origin'], [segment.destinationCode, 'destination']]) {
    if (code && !/^[A-Z]{3}$/i.test(code.trim())) add(`code-${end}`, 'warning', `${label}: the ${end} airport code should be 3 letters.`);
  }
  if (originLabel(segment) && originLabel(segment) === destinationLabel(segment)) {
    add('same-airport', 'error', `${label}: origin and destination are the same.`);
  }
  if (segment.departureDate && segment.departureDate < today) {
    add('past', 'warning', `${label}: the departure date is in the past.`);
  }
  const days = daysBetween(segment.departureDate, segment.arrivalDate);
  if (days === null) return;
  if (days < -1) add('arrives-before', 'error', `${label}: it lands before it departs.`);
  else if (days === -1) add('date-line', 'warning', `${label}: it lands the day before it departs. That only happens across the date line.`);
  else if (days > 2) add('long', 'warning', `${label}: it lands ${days} days after it departs.`);
  else if (days === 0 && segment.departureTime && segment.arrivalTime && segment.arrivalTime <= segment.departureTime) {
    add('overnight', 'warning', `${label}: it lands earlier than it departs on the same date. Check if it lands the next day.`);
  }
}

type Reporter = (id: string, severity: Severity, message: string) => void;

export function validateQuotation(quotation: Quotation, output: string, today: string): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const add = (section: FormSection, id: string, severity: Severity, message: string, segmentId?: string) =>
    issues.push({ id: `${section}-${id}${segmentId ? `-${segmentId}` : ''}`, severity, section, message, segmentId });
  if (!hasContent(quotation)) return issues;

  const groups = groupSegments(quotation).map((group) => ({
    ...group,
    segments: group.segments.filter((segment) => !isSegmentBlank(segment)),
  })).filter((group) => group.segments.length > 0);

  if (groups.length === 0) add('flights', 'none', 'warning', 'No flights added yet.');

  const flights: { segment: FlightSegment; label: string }[] = [];
  for (const group of groups) {
    group.segments.forEach((segment, index) => {
      const label = group.segments.length > 1 ? `${group.heading}, segment ${index + 1}` : group.heading;
      flights.push({ segment, label });
      validateSegment(segment, label, today, (id, severity, message) => add('flights', id, severity, message, segment.id));
      const previous = group.segments[index - 1];
      if (previous && destinationLabel(previous) && originLabel(segment) && destinationLabel(previous) !== originLabel(segment)) {
        add('flights', 'gap', 'warning',
          `${label}: it leaves from ${originLabel(segment)}, but the flight before it lands in ${destinationLabel(previous)}.`, segment.id);
      }
    });
  }
  flights.forEach(({ segment, label }, index) => {
    const previous = flights[index - 1]?.segment;
    if (!previous) return;
    const sameAirport = destinationLabel(previous) === originLabel(segment);
    const wait = sameAirport
      ? minutesBetween(previous.arrivalDate, previous.arrivalTime, segment.departureDate, segment.departureTime)
      : minutesBetween(previous.departureDate, previous.departureTime, segment.departureDate, segment.departureTime);
    if (wait !== null && wait < 0) {
      add('flights', 'order', 'error', `${label}: it departs before the previous flight lands. Check the dates or the order.`, segment.id);
    }
  });

  const hiddenReturns = quotation.segments.filter((segment) => segment.direction === 'return' && !isSegmentBlank(segment)).length;
  if (quotation.tripType === 'one-way' && hiddenReturns > 0) {
    add('trip', 'hidden-return', 'warning', `${hiddenReturns} return ${hiddenReturns === 1 ? 'flight is' : 'flights are'} left out because the trip type is One Way.`);
  }
  if ((quotation.tripType === 'round-trip' || quotation.tripType === 'open-jaw') && groups.length > 0) {
    const out = groups.find((group) => group.heading === 'Departure Flight')?.segments;
    const back = groups.find((group) => group.heading === 'Return Flight')?.segments;
    if (!back) add('trip', 'no-return', 'warning', 'No return flight added yet.');
    if (!out) add('trip', 'no-departure', 'warning', 'No departure flight added yet.');
    if (out && back) {
      const closes = originLabel(out[0]) === destinationLabel(back[back.length - 1])
        && destinationLabel(out[out.length - 1]) === originLabel(back[0]);
      const complete = [originLabel(out[0]), destinationLabel(out[out.length - 1]), originLabel(back[0]), destinationLabel(back[back.length - 1])].every(Boolean);
      if (complete && quotation.tripType === 'round-trip' && !closes) {
        add('trip', 'open-jaw', 'warning', `The route is ${buildAutoRoute(quotation)}. Choose Open Jaw if that is intended.`);
      }
      if (complete && quotation.tripType === 'open-jaw' && closes) {
        add('trip', 'round', 'warning', 'Both journeys use the same airports, so this is a Round Trip.');
      }
    }
  }
  const airlines = resolveAirlines(quotation).map((name) => name.toLowerCase());
  const unlisted = [...new Set(flights.map(({ segment }) => segment.airline.trim()).filter((name) => name && !airlines.includes(name.toLowerCase())))];
  if (unlisted.length > 0) {
    add('trip', 'airline', 'warning', `${unlisted.join(' and ')} is on a flight but not in the airline list.`);
  }
  if (airlines.length === 0 && flights.length > 0) add('trip', 'no-airline', 'warning', 'No airline added yet.');

  const { passengers } = quotation;
  const total = totalPassengers(passengers);
  if (total === 0 && !passengers.descriptionOverride.trim()) add('passengers', 'none', 'warning', 'No passengers added yet.');
  if (passengers.infants > passengers.adults && passengers.adults > 0) {
    add('passengers', 'infants', 'warning', 'There are more infants than adults.');
  }
  if (passengers.farePayingOverride !== null && total > 0 && passengers.farePayingOverride > total) {
    add('passengers', 'paying', 'warning', 'More fare paying passengers than passengers.');
  }

  const payingCount = farePayingCount(passengers);
  quotation.fares.forEach((fare, index) => {
    const name = quotation.fares.length > 1 ? `${fare.label.trim() || `Option ${index + 1}`}: ` : '';
    // "Option 2: no fare added yet." or, with one fare, "No fare added yet."
    const say = (text: string) => (name ? `${name}${text}` : `${text[0].toUpperCase()}${text.slice(1)}`);
    const { regular, discounted } = farePrices(fare, payingCount);
    if (fare.breakdown) {
      const unreadable = ([['base fare', fare.breakdown.baseFare], ['tax', fare.breakdown.tax]] as const)
        .filter(([, typed]) => typed.trim() !== '' && evaluateAmount(typed) === null).map(([what]) => what);
      if (unreadable.length > 0) add('fare', `sum-${index}`, 'error', say(`the ${unreadable.join(' and the ')} is not a number or a sum.`));
    }
    if (regular === null && discounted === null) {
      const perPerson = fare.breakdown?.amountsAre === 'each' && payingCount < 1;
      add('fare', `none-${index}`, 'warning', say(perPerson
        ? 'add passengers. The base fare and tax are per passenger.'
        : fare.breakdown ? 'type the base fare and the tax.' : 'no fare added yet.'));
      return;
    }
    if (regular !== null && discounted !== null && discounted > regular) {
      // Worked out from base fare and tax, a card machine charge can outweigh a small discount.
      add('fare', `higher-${index}`, fare.breakdown ? 'warning' : 'error', say('the price after discount is higher than the price before discount.'));
    }
    if (payingCount < 1) add('fare', `count-${index}`, 'warning', say('add passengers to show the price per passenger.'));
    // Worked out prices are shared out by the app, so only hand typed ones can disagree.
    if (fare.breakdown) return;
    for (const [amount, manual, kind] of [
      [regular, fare.regularPerPassengerOverride, 'regular'],
      [discounted, fare.discountedPerPassengerOverride, 'discounted'],
    ] as const) {
      const worked = perPassengerFare(amount, payingCount);
      if (manual !== null && worked !== null && manual !== worked) {
        add('fare', `manual-${kind}-${index}`, 'warning',
          `${name}the ${kind} per passenger fare is set to ${formatMoney(manual, fare.currency)}, but the total works out to ${formatMoney(worked, fare.currency)}.`);
      }
    }
  });

  const { baggage, tripType } = quotation;
  const twoWay = tripType === 'round-trip' || tripType === 'open-jaw';
  const noDeparture = isAllowanceEmpty(baggage.departure);
  const noReturn = isAllowanceEmpty(baggage.return);
  if (noDeparture && (!twoWay || baggage.sameBothWays || noReturn)) {
    add('baggage', 'none', 'warning', 'No baggage allowance added, so the quotation leaves that section out.');
  } else if (twoWay && !baggage.sameBothWays && noDeparture !== noReturn) {
    add('baggage', 'one-way-only', 'warning', `No baggage allowance for the ${noReturn ? 'return' : 'departure'} flight.`);
  }
  const heavy = (twoWay && !baggage.sameBothWays ? ['departure', 'return'] as const : ['departure'] as const).some((direction) => {
    const { checked } = baggage[direction];
    return checkedConcept(checked) === 'piece' && checked.weightKg !== null && checked.weightKg > MAX_PIECE_KG;
  });
  if (heavy) add('baggage', 'heavy-piece', 'error', `A checked piece is set above ${MAX_PIECE_KG}Kg. No single piece can weigh more than that.`);

  const enabled = (id: string) => quotation.conditions.some((condition) => condition.id === id && condition.enabled);
  if (enabled('refundable') && enabled('nonrefundable')) add('conditions', 'refund', 'error', 'Both Refundable and Non-refundable are selected.');
  if (enabled('changeable') && enabled('nonchangeable')) add('conditions', 'change', 'error', 'Both Changeable and Non-changeable are selected.');
  for (const condition of quotation.conditions) {
    if (condition.enabled && !condition.text.trim()) {
      add('conditions', `empty-${condition.id}`, 'warning', `${conditionDefinition(condition.id).label} is selected but has no text.`);
    }
  }
  const texts: [string, string, FormSection][] = [
    ...quotation.conditions.filter((condition) => condition.enabled)
      .map((condition): [string, string, FormSection] => [condition.id, condition.text, 'conditions']),
    ...quotation.customNotes.map((note): [string, string, FormSection] => [note.id, note.text, 'conditions']),
    ...quotation.fares.map((fare): [string, string, FormSection] => [fare.id, fare.conditions, 'fare']),
  ];
  for (const [id, text, section] of texts) {
    const phrase = mentionsConnections(text);
    if (phrase) add(section, `phrase-${id}`, 'error', `A note mentions "${phrase}", so that line is left out. Reword it to include it.`);
  }
  findFormattingViolations(output).forEach((problem, index) => add('trip', `format-${index}`, 'error', `Formatting: ${problem}`));
  return issues;
}