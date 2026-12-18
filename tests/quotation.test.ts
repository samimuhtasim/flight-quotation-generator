import { describe, expect, it } from 'vitest';
import { AIRPORTS } from '../src/data/airports';
import { AIRLINES } from '../src/data/airlines';
import { findAirport } from '../src/lib/airportLookup';
import { createBreakdown, createFare, createQuotation, createSegment } from '../src/lib/quotationFactory';
import { formatDuration, formatQuotation, transitLine } from '../src/lib/quotationFormatter';
import { buildAutoRoute, buildRouteHeading } from '../src/lib/routeBuilder';
import { findFormattingViolations } from '../src/lib/textRules';
import { formatTime12, parseTimeInput } from '../src/lib/timeFormatter';
import { formatQuotationDate, ordinal } from '../src/lib/dateFormatter';
import { formatMoney, parseAmount } from '../src/lib/currencyFormatter';
import { formatBaggageItem } from '../src/lib/baggageFormatter';
import { evaluateAmount, farePayingCount, farePrices } from '../src/lib/fareCalculator';
import { tripAirline, tripDirection, workOutMargin, type CommissionList } from '../src/lib/commission';
import { readCommissionSheet } from '../src/lib/commissionSheet';
import { lock, unlock } from '../src/lib/lockbox';
import { validateQuotation } from '../src/lib/validationEngine';
import { createSampleQuotation } from '../src/data/sampleQuotation';
import type { BaggageItem, Direction, FareBreakdown, FlightSegment, Quotation } from '../src/types/quotation';

const TODAY = '2026-11-01';

/** "DAC MAA 2026-11-13 10:45 2026-11-13 12:55" */
function flight(direction: Direction, text: string, extra: Partial<FlightSegment> = {}): FlightSegment {
  const [from, to, departureDate, departureTime, arrivalDate, arrivalTime] = text.split(' ');
  return createSegment(direction, {
    originCode: from, originCity: findAirport(from)!.city, destinationCode: to, destinationCity: findAirport(to)!.city,
    departureDate, departureTime, arrivalDate, arrivalTime, ...extra,
  });
}

function build(change: (quotation: Quotation) => void): Quotation {
  const quotation = createQuotation();
  quotation.segments = [];
  change(quotation);
  return quotation;
}

const text = (quotation: Quotation) => formatQuotation(quotation, 'none');
const issues = (quotation: Quotation) => validateQuotation(quotation, formatQuotation(quotation, 'markdown'), TODAY).map((issue) => issue.id);

const oneWay = () => build((quotation) => {
  quotation.tripType = 'one-way';
  quotation.airlines = ['US Bangla Airlines'];
  quotation.passengers.adults = 2;
  quotation.segments = [flight('departure', 'DAC MAA 2026-11-13 10:45 2026-11-13 12:55')];
  quotation.baggage.departure.cabin.weightKg = 7;
  quotation.baggage.departure.checked.weightKg = 30;
  quotation.fares = [createFare(undefined, { regularTotal: 39140, discountedTotal: 38000 })];
});

const roundTrip = () => build((quotation) => {
  quotation.airlines = ['Malaysia Airlines'];
  quotation.passengers.adults = 2;
  quotation.segments = [
    flight('departure', 'DAC KUL 2026-12-20 22:55 2026-12-21 04:55'),
    flight('return', 'KUL DAC 2027-01-17 19:50 2027-01-17 21:55'),
  ];
  quotation.baggage.departure.cabin.weightKg = 7;
  quotation.baggage.departure.checked.weightKg = 25;
  quotation.fares = [createFare(undefined, { regularTotal: 138988, discountedTotal: 135000 })];
});

const openJaw = () => build((quotation) => {
  quotation.tripType = 'open-jaw';
  quotation.airlines = ['Emirates'];
  quotation.cabinClass = 'Business';
  quotation.passengers.adults = 1;
  quotation.output.checkedBaggageFirst = true;
  quotation.segments = [
    flight('departure', 'DAC DXB 2026-12-05 01:00 2026-12-05 04:25'),
    flight('departure', 'DXB MAN 2026-12-05 07:10 2026-12-05 11:15'),
    flight('return', 'LHR DXB 2026-12-20 15:50 2026-12-21 02:40'),
    flight('return', 'DXB DAC 2026-12-21 04:30 2026-12-21 10:55'),
  ];
  quotation.baggage.departure = {
    cabin: { weightKg: null, pieces: 2, perPassenger: false }, checked: { weightKg: 40, pieces: null, perPassenger: false },
  };
  quotation.fares = [createFare(undefined, { regularTotal: 643433, discountedTotal: 623000 })];
});

describe('the three quotations in the brief', () => {
  it('matches the one way example', () => {
    expect(text(oneWay())).toBe(`DAC - MAA
US Bangla Airlines
2 Adults

Departure Flight
13th November departure from Dhaka at 10:45 AM - landing in Chennai at 12:55 PM

Baggage Allowance:
* Cabin baggage: 7Kg per passenger.
* Checked baggage: 30Kg per passenger.

BDT 39,140 (Before discount | BDT 19,570 per pax)
BDT 38,000 (After discount | Cash / NPSB Bank Transfer | BDT 19,000 per pax)

Please note:
* The price shown here is the current price and can change at any moment due to availability from the airlines.`);
  });

  it('matches the round trip example, including an overnight arrival and a new year', () => {
    expect(text(roundTrip())).toBe(`DAC - KUL - DAC
Malaysia Airlines
2 Adults

Departure Flight
20th December departure from Dhaka at 10:55 PM - landing in Kuala Lumpur on 21st December at 04:55 AM

Return Flight
17th January departure from Kuala Lumpur at 07:50 PM - landing in Dhaka at 09:55 PM

Baggage Allowance:
* Cabin baggage: 7Kg per passenger.
* Checked baggage: 25Kg per passenger.

BDT 138,988 (Before discount | BDT 69,494 per pax)
BDT 135,000 (After discount | Cash / NPSB Bank Transfer | BDT 67,500 per pax)

Please note:
* The price shown here is the current price and can change at any moment due to availability from the airlines.`);
  });

  it('matches the open jaw example', () => {
    expect(text(openJaw())).toBe(`DAC - MAN / LHR - DAC
Emirates
Business Class | 1 Adult

Departure Flight
5th December departure from Dhaka at 01:00 AM - landing in Dubai at 04:25 AM
Transit in Dubai for 2 hours 45 minutes
5th December departure from Dubai at 07:10 AM - landing in Manchester at 11:15 AM

Return Flight
20th December departure from London Heathrow at 03:50 PM - landing in Dubai on 21st December at 02:40 AM
Transit in Dubai for 1 hour 50 minutes
21st December departure from Dubai at 04:30 AM - landing in Dhaka at 10:55 AM

Baggage Allowance:
* Checked baggage: 40Kg (no single piece over 30Kg).
* Cabin baggage: 2 Pieces.

BDT 643,433 (Before discount)
BDT 623,000 (After discount | Cash / NPSB Bank Transfer)

Please note:
* The price shown here is the current price and can change at any moment due to availability from the airlines.`);
  });

  it('raises nothing for complete quotations', () => {
    for (const quotation of [oneWay(), roundTrip(), openJaw()]) expect(issues(quotation)).toEqual([]);
  });

  it('bolds headings the same way in both styles', () => {
    const markdown = formatQuotation(roundTrip(), 'markdown');
    for (const heading of ['DAC - KUL - DAC', 'Departure Flight', 'Return Flight', 'Baggage Allowance:', 'Please note:']) {
      expect(markdown).toContain(`**${heading}**`);
    }
    expect(formatQuotation(roundTrip(), 'whatsapp')).toBe(markdown.replaceAll('**', '*'));
  });
});

describe('routes', () => {
  it('leaves connection airports out of the heading', () => {
    const quotation = build((value) => {
      value.segments = [
        flight('departure', 'DAC DOH 2026-12-01 03:00 2026-12-01 06:00'), flight('departure', 'DOH BCN 2026-12-01 08:00 2026-12-01 13:00'),
        flight('return', 'BCN DOH 2026-12-20 15:00 2026-12-20 23:00'), flight('return', 'DOH DAC 2026-12-21 01:00 2026-12-21 09:00'),
      ];
    });
    expect(buildAutoRoute(quotation)).toBe('DAC - BCN - DAC');
    expect(text(quotation)).toContain('departure from Doha');
  });

  it('builds multi city routes from journeys and hides connections', () => {
    const quotation = build((value) => {
      value.tripType = 'multi-city';
      value.segments = [
        flight('departure', 'DAC BKK 2026-12-01 10:00 2026-12-01 13:00'), flight('departure', 'BKK SIN 2026-12-01 15:00 2026-12-01 18:00'),
        flight('departure', 'SIN KUL 2026-12-05 10:00 2026-12-05 11:00'), flight('departure', 'KUL DAC 2026-12-09 10:00 2026-12-09 12:00'),
      ];
    });
    expect(buildAutoRoute(quotation)).toBe('DAC - SIN - KUL - DAC');
    expect(text(quotation)).toContain('Flight 3');
  });

  it('normalises a manual heading', () => {
    const quotation = oneWay();
    quotation.routeHeadingOverride = 'DAC-MAN/LHR–DAC';
    expect(buildRouteHeading(quotation)).toBe('DAC - MAN / LHR - DAC');
  });

  it('shows only the departure while the return is empty', () => {
    const quotation = roundTrip();
    quotation.segments = [quotation.segments[0], createSegment('return')];
    expect(buildAutoRoute(quotation)).toBe('DAC - KUL');
    expect(text(quotation)).not.toContain('Return Flight');
  });

  it('handles a domestic one way', () => {
    const quotation = build((value) => {
      value.tripType = 'one-way';
      value.segments = [flight('departure', 'DAC CXB 2026-12-03 09:15 2026-12-03 10:20')];
    });
    expect(text(quotation)).toContain("3rd December departure from Dhaka at 09:15 AM - landing in Cox's Bazar at 10:20 AM");
  });
});

describe('passengers and fares', () => {
  it('combines adults, children and infants, and leaves infants out of the division', () => {
    const quotation = oneWay();
    quotation.passengers = { ...quotation.passengers, adults: 2, children: 2, infants: 1 };
    expect(text(quotation)).toContain('2 Adults, 2 Children, 1 Infant');
    expect(farePayingCount(quotation.passengers)).toBe(4);
    expect(text(quotation)).toContain('BDT 39,140 (Before discount | BDT 9,785 per pax)');
    quotation.passengers.infantsPayFare = true;
    expect(farePayingCount(quotation.passengers)).toBe(5);
  });

  it('describes passenger groups', () => {
    const quotation = oneWay();
    quotation.passengers = { ...quotation.passengers, adults: 0, extraGroups: [{ id: 'a', label: 'Student', count: 1 }, { id: 'b', label: 'Dependant', count: 1 }] };
    expect(text(quotation)).toContain('2 Passengers | 1 Student, 1 Dependant');
    quotation.cabinClass = 'Business';
    quotation.passengers = { ...quotation.passengers, adults: 2, extraGroups: [] };
    expect(text(quotation)).toContain('Business Class | 2 Adults');
  });

  it('prints one fare without calling it a discount', () => {
    const quotation = oneWay();
    quotation.fares = [createFare(undefined, { regularTotal: 39140, paymentDescription: '' })];
    expect(text(quotation)).toContain('\nBDT 39,140 (BDT 19,570 per pax)\n');
    expect(text(quotation)).not.toMatch(/discount/i);
  });

  it('prints several fares with their own labels and conditions', () => {
    const quotation = oneWay();
    quotation.fares = [
      createFare(undefined, { label: 'Economy Class', regularTotal: 100001, discountedTotal: 95000, conditions: 'Nonrefundable' }),
      createFare(undefined, { label: 'Business Class', discountedTotal: 250000, conditions: 'Refundable with a BDT 5,000 fee\nOne free date change' }),
    ];
    expect(text(quotation)).toContain(`Economy Class
BDT 100,001 (Before discount | BDT 50,001 per pax)
BDT 95,000 (After discount | Cash / NPSB Bank Transfer | BDT 47,500 per pax)
* Non-refundable.

Business Class
BDT 250,000 (Cash / NPSB Bank Transfer | BDT 125,000 per pax)
* Refundable with a BDT 5,000 fee.
* One free date change.`);
  });

  it('honours a manual per passenger figure and points out the mismatch', () => {
    const quotation = oneWay();
    quotation.fares[0].discountedPerPassengerOverride = 18500;
    expect(text(quotation)).toContain('BDT 18,500 per pax)');
    expect(issues(quotation)).toContain('fare-manual-discounted-0');
  });

  it('keeps decimals and reads local number formats', () => {
    expect(formatMoney(1250.5, 'usd')).toBe('USD 1,250.50');
    expect(parseAmount('1,38,988')).toBe(138988);
    expect(parseAmount('BDT 138,988')).toBe(138988);
    expect(parseAmount('')).toBeNull();
  });
});

describe('baggage', () => {
  it('keeps pieces and weights apart', () => {
    expect(formatBaggageItem({ pieces: 1, weightKg: 7, perPassenger: true })).toBe('1 Pc x 7Kg per passenger');
    expect(formatBaggageItem({ pieces: null, weightKg: 25, perPassenger: true })).toBe('25Kg per passenger');
    expect(formatBaggageItem({ pieces: 2, weightKg: 23, perPassenger: true })).toBe('2 x 23Kg per passenger');
    expect(formatBaggageItem({ pieces: 2, weightKg: null, perPassenger: false })).toBe('2 Pieces');
  });

  it('counts checked baggage by piece at 23Kg each, or by weight with a note above 30Kg', () => {
    const checked = (values: Partial<BaggageItem>) => formatBaggageItem({ pieces: null, weightKg: null, perPassenger: true, ...values }, 'checked');
    expect(checked({ pieces: 2 })).toBe('2 Pieces x 23Kg per passenger');
    expect(checked({ pieces: 1, weightKg: 32, concept: 'piece' })).toBe('1 Piece x 32Kg per passenger');
    expect(checked({ weightKg: 30 })).toBe('30Kg per passenger');
    expect(checked({ weightKg: 40 })).toBe('40Kg per passenger (no single piece over 30Kg)');
    expect(checked({ weightKg: 40, pieces: 2, concept: 'weight' })).toBe('40Kg per passenger (no single piece over 30Kg)');
    expect(checked({ concept: 'piece' })).toBe('');

    const quotation = oneWay();
    quotation.baggage.departure.checked = { pieces: 1, weightKg: 32, perPassenger: true, concept: 'piece' };
    expect(issues(quotation)).toContain('baggage-heavy-piece');
  });

  it('separates different allowances and leaves the section out when empty', () => {
    const quotation = roundTrip();
    quotation.baggage = {
      sameBothWays: false,
      departure: { cabin: { weightKg: 7, pieces: null, perPassenger: true }, checked: { weightKg: 30, pieces: null, perPassenger: true } },
      return: { cabin: { weightKg: 7, pieces: null, perPassenger: true }, checked: { weightKg: 40, pieces: null, perPassenger: true } },
    };
    expect(text(quotation)).toContain(`Baggage Allowance:
Departure Flight:
* Cabin baggage: 7Kg per passenger.
* Checked baggage: 30Kg per passenger.
Return Flight:
* Cabin baggage: 7Kg per passenger.
* Checked baggage: 40Kg per passenger (no single piece over 30Kg).`);
    const none = createQuotation().baggage;
    const without = { ...quotation, baggage: none };
    expect(text(without)).not.toMatch(/baggage/i);
    expect(issues(without)).toContain('baggage-none');
  });
});

describe('house style', () => {
  it('removes emojis and ampersands and evens out dashes in user text', () => {
    const quotation = oneWay();
    quotation.airlines = ['Simon & Garfunkel Air'];
    quotation.customNotes = [{ id: 'n', text: 'Passport & visa needed ✈️– check first\nHand-carry only' }];
    const output = text(quotation);
    expect(output).toContain('* Passport and visa needed - check first.');
    expect(output).toContain('* Hand-carry only.');
    expect(findFormattingViolations(output)).toEqual([]);
  });

  it('prints a transit line between connecting flights, worked out from their own times', () => {
    const leg = (values: Partial<FlightSegment>) => createSegment('departure', values);
    const quotation = build((value) => {
      value.tripType = 'one-way';
      value.conditions = [];
      value.segments = [
        leg({ originCode: 'DAC', originCity: 'Dhaka', destinationCode: 'DOH', destinationCity: 'Doha', departureDate: '2027-03-01', departureTime: '22:00', arrivalDate: '2027-03-02', arrivalTime: '01:00' }),
        leg({ originCode: 'DOH', originCity: 'Doha', destinationCode: 'LHR', destinationCity: 'London Heathrow', departureDate: '2027-03-02', departureTime: '02:30', arrivalDate: '2027-03-02', arrivalTime: '07:15' }),
        leg({ originCode: 'LHR', originCity: 'London Heathrow', destinationCode: 'YYZ', destinationCity: 'Toronto', departureDate: '2027-03-03', departureTime: '09:15', arrivalTime: '12:00' }),
      ];
    });
    const output = text(quotation);
    expect(output).toContain('landing in Doha on 2nd March at 01:00 AM\nTransit in Doha for 1 hour 30 minutes\n2nd March departure from Doha');
    expect(output).toContain('Transit in London Heathrow for 1 day 2 hours\n3rd March departure');
    expect(findFormattingViolations(output)).toEqual([]);

    quotation.output = { ...quotation.output, showTransits: false };
    expect(text(quotation)).not.toContain('Transit');
  });

  it('prints no transit line when it cannot be worked out', () => {
    const leg = (values: Partial<FlightSegment>) => createSegment('departure', { departureDate: '2027-03-02', ...values });
    // A change of airport, and a missing landing time.
    expect(transitLine(leg({ destinationCode: 'LHR', arrivalTime: '07:00' }), leg({ originCode: 'LGW', departureTime: '10:00' }))).toBe('');
    expect(transitLine(leg({ destinationCode: 'DOH' }), leg({ originCode: 'DOH', departureTime: '10:00' }))).toBe('');
    expect(formatDuration(45)).toBe('45 minutes');
    expect(formatDuration(60)).toBe('1 hour');
  });

  it('keeps a typed note about a transit visa', () => {
    const quotation = oneWay();
    quotation.customNotes = [{ id: 'n', text: 'Transit visa required for Doha' }];
    expect(text(quotation)).toContain('* Transit visa required for Doha.');
    expect(issues(quotation)).not.toContain('conditions-phrase-n');
  });

  it('never prints connection talk, and says so', () => {
    const quotation = oneWay();
    quotation.customNotes = [{ id: 'n', text: 'Layover of 3 hours in Doha\nMeals included' }];
    expect(text(quotation)).not.toMatch(/layover/i);
    expect(text(quotation)).toContain('* Meals included.');
    expect(issues(quotation)).toContain('conditions-phrase-n');
  });

  it('hides flight numbers, terminals and years until asked', () => {
    const quotation = oneWay();
    Object.assign(quotation.segments[0], { flightNumber: 'BS 205', departureTerminal: '1' });
    expect(text(quotation)).not.toMatch(/BS 205|Terminal|2026/);
    quotation.output = { ...quotation.output, showFlightNumbers: true, showTerminals: true, showYear: true };
    expect(text(quotation)).toContain('13th November 2026 departure from Dhaka (Terminal 1) at 10:45 AM - landing in Chennai at 12:55 PM (BS 205)');
  });

  it('prints only what is known', () => {
    const quotation = build((value) => {
      value.tripType = 'one-way';
      value.conditions = [];
      value.segments = [createSegment('departure', { originCity: 'Dhaka', destinationCity: 'Chennai', departureTime: '10:45' })];
    });
    expect(text(quotation)).toBe('Dhaka - Chennai\n\nDeparture Flight\nDeparture from Dhaka at 10:45 AM - landing in Chennai');
    expect(formatQuotation(createQuotation(), 'markdown')).not.toContain('undefined');
  });
});

describe('dates and times', () => {
  it('uses ordinals, full months and a 12 hour clock', () => {
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 31].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '23rd', '31st']);
    expect(formatQuotationDate('2026-12-21')).toBe('21st December');
    expect(['00:05', '12:00', '12:55', '23:59'].map(formatTime12)).toEqual(['12:05 AM', '12:00 PM', '12:55 PM', '11:59 PM']);
  });

  it('reads the ways agents type times', () => {
    const cases: [string, string | null][] = [
      ['10:45 PM', '22:45'], ['1045p', '22:45'], ['22:55', '22:55'], ['2255', '22:55'], ['7pm', '19:00'], ['230', '02:30'],
      ['12:05 am', '00:05'], ['12 pm', '12:00'], ['10.45 a.m.', '10:45'], ['0035', '00:35'], ['10:4', null], ['25:00', null], ['7', null], ['', null],
    ];
    for (const [input, expected] of cases) expect([input, parseTimeInput(input)]).toEqual([input, expected]);
  });
});

describe('validation', () => {
  it('flags an overnight flight with the wrong arrival date', () => {
    const quotation = roundTrip();
    quotation.segments[0].arrivalDate = '2026-12-20';
    expect(issues(quotation).some((id) => id.startsWith('flights-overnight'))).toBe(true);
  });

  it('flags flights out of order, gaps and contradictions', () => {
    const quotation = openJaw();
    quotation.segments = [quotation.segments[1], quotation.segments[0], ...quotation.segments.slice(2)];
    expect(issues(quotation).some((id) => id.startsWith('flights-order'))).toBe(true);
    const mixed = oneWay();
    mixed.conditions = mixed.conditions.map((condition) => ({ ...condition, enabled: true }));
    mixed.fares[0].discountedTotal = 50000;
    expect(issues(mixed)).toEqual(expect.arrayContaining(['conditions-refund', 'conditions-change', 'fare-higher-0']));
  });

  it('suggests open jaw when a round trip does not close', () => {
    const quotation = openJaw();
    quotation.tripType = 'round-trip';
    expect(issues(quotation)).toContain('trip-open-jaw');
  });
});

describe('reference data', () => {
  it('has unique, well formed codes', () => {
    expect(new Set(AIRPORTS.map((airport) => airport.code)).size).toBe(AIRPORTS.length);
    expect(AIRPORTS.filter((airport) => !/^[A-Z]{3}$/.test(airport.code) || !airport.city || !airport.name || !/^[A-Z]{2}$/.test(airport.country))).toEqual([]);
    expect(new Set(AIRLINES.map((airline) => airline.code)).size).toBe(AIRLINES.length);
  });
});

describe('fare from base fare and tax', () => {
  // The worked example on the FlightCalc sheet, for 2 passengers.
  const fareWith = (values: Partial<FareBreakdown> = {}) =>
    createFare(undefined, { breakdown: { ...createBreakdown(), baseFare: '43,358', tax: '100156', ...values } });
  const prices = (values: Partial<FareBreakdown> = {}, paying = 2) => farePrices(fareWith(values), paying);

  it('leaves AIT out of the price and rounds per passenger, with the total made from that', () => {
    expect(prices()).toMatchObject({ regular: 143514, regularEach: 71757, discounted: 140478, discountedEach: 70239 });
    // 140,478.94 for 3 is 46,826.31 each, so 46,826 x 3.
    expect(prices({}, 3)).toMatchObject({ regular: 143514, discounted: 140478, discountedEach: 46826 });
    expect(prices({ discountPercent: 5 })).toMatchObject({ discounted: 141346, discountedEach: 70673 });
    expect(prices({ posChargePercent: 1 })).toMatchObject({ discounted: 141884, discountedEach: 70942 });
  });

  it('prints the worked out prices', () => {
    const quotation = oneWay();
    quotation.fares = [fareWith()];
    expect(text(quotation)).toContain('BDT 143,514 (Before discount | BDT 71,757 per pax)\nBDT 140,478 (After discount | Cash / NPSB Bank Transfer | BDT 70,239 per pax)');
    expect(text(quotation)).not.toMatch(/margin|supplier|commission|AIT/i);
  });

  it('reads amounts like a spreadsheet cell, as totals or per passenger', () => {
    expect(['43358', '43,358', '=21679*2', '21,679 x 2', '(21000+679)*2', 'BDT 43,358', '1,38,988', ' 100 / 4 '].map(evaluateAmount))
      .toEqual([43358, 43358, 43358, 43358, 43358, 43358, 138988, 25]);
    expect(['', 'abc', '2**3', '5/0', '-5', '43358)', 'alert(1)', '1e9'].map(evaluateAmount)).toEqual([null, null, null, null, null, null, null, null]);
    expect(prices({ baseFare: '21679', tax: '50078', amountsAre: 'each' })).toMatchObject({ regular: 143514, discounted: 140478 });
    expect(prices({ baseFare: '21679', tax: '50078', amountsAre: 'each' }, 0)).toMatchObject({ regular: null, discounted: null });
    expect(prices({ tax: '' })).toMatchObject({ regular: null, discounted: null });
  });

  it('says when a sum cannot be read', () => {
    const quotation = oneWay();
    quotation.fares = [fareWith({ baseFare: '43358+' })];
    expect(issues(quotation)).toContain('fare-sum-0');
  });

  it('starts new fares on the calculator, keeps typed prices typed, and opens older drafts', () => {
    expect(createFare().breakdown).toMatchObject({ discountPercent: 7, baseFare: '', amountsAre: 'total' });
    expect(createSampleQuotation(new Date(2026, 10, 1)).fares[0].breakdown).toBeNull();
    const typed = oneWay();
    typed.fares = [createFare(undefined, { breakdown: null, regularTotal: 140909.48, discountedTotal: null })];
    expect(text(typed)).toContain('BDT 140,909 (Cash / NPSB Bank Transfer | BDT 70,455 per pax)');
  });
});

describe('commission and margin', () => {
  const rate = (percent: number | null, note = '') => ({ percent, note });
  const all = (percent: number | null) => ({ inbound: rate(percent), outbound: rate(percent), soto: rate(percent) });
  const list: CommissionList = {
    source: 'Test list',
    rows: [
      { airline: 'Q1', active: true, flightType: 'International', commission: all(7), markup: all(0) },
      { airline: 'Q2', active: true, flightType: 'International', commission: all(0), markup: all(12) },
      { airline: 'Q3', active: true, flightType: 'International', commission: { inbound: rate(null), outbound: rate(7), soto: rate(null) }, markup: all(0) },
      { airline: 'Q4', active: true, flightType: 'International', commission: { inbound: rate(0), outbound: rate(7, 'Except infant'), soto: rate(0) }, markup: all(0) },
      { airline: 'Q5', active: false, flightType: 'International', commission: all(0), markup: all(10) },
    ],
  };
  const trip = (flight: string, ...route: string[]) => route.slice(0, -1).map((from, index) =>
    createSegment('departure', { flightNumber: `${flight} ${100 + index}`, originCode: from, destinationCode: route[index + 1] }));
  const margin = (segments: FlightSegment[], values: Partial<FareBreakdown>, paying = 2) => workOutMargin(
    createFare(undefined, { breakdown: { ...createBreakdown(), baseFare: '43358', tax: '100156', ...values } }),
    { segments, airlines: [] }, list, paying,
  );

  it('finds the airline and the direction from the flights', () => {
    expect(tripAirline({ segments: trip('ET', 'DAC', 'ADD'), airlines: [] })).toBe('ET');
    expect(tripAirline({ segments: [createSegment('departure', { airline: 'Emirates' })], airlines: [] })).toBe('EK');
    expect(tripDirection(trip('ET', 'DAC', 'ADD', 'NBO'))).toBe('outbound');
    expect(tripDirection(trip('ET', 'NBO', 'ADD', 'DAC', 'ADD', 'NBO'))).toBe('inbound');
    expect(tripDirection(trip('EK', 'DXB', 'LHR'))).toBe('soto');
    expect(tripDirection([createSegment('departure')])).toBeNull();
  });

  it('works out supplier payable and margin with AIT on base after commission plus tax', () => {
    // Commission 3,035.06; AIT 0.3% of 140,478.94 is 421.44; supplier payable 140,900.
    expect(margin(trip('Q1', 'DAC', 'ADD'), {})).toMatchObject({
      direction: 'outbound', commissionPercent: 7, commission: 3035, ait: 421, supplierPayable: 140900, quoted: 140478, margin: -422,
    });
    expect(margin(trip('Q1', 'DAC', 'ADD'), { discountPercent: 5 })).toMatchObject({ quoted: 141346, margin: 446 });
    // A commission typed in the fare box wins over the list.
    expect(margin(trip('Q1', 'DAC', 'ADD'), { commission: { airline: null, direction: null, percent: 9, source: null } }))
      .toMatchObject({ commissionPercent: 9, supplierPayable: 140031 });
  });

  it('takes the website markup out of GoZayaan fares, and asks where the fare is from', () => {
    const websiteFare = (source: 'gds' | 'gozayaan' | null, base: string) => margin(trip('Q2', 'DAC', 'CCU'), {
      baseFare: base, tax: '5000', discountPercent: 0, commission: { airline: null, direction: null, percent: null, source },
    }, 1);
    expect(websiteFare(null, '11200')).toMatchObject({ needsSource: true, markupPercent: 12 });
    expect(websiteFare('gozayaan', '11200')).toMatchObject({ airlineBase: 10000, ait: 45, supplierPayable: 15045, quoted: 16200, margin: 1155 });
    expect(websiteFare('gds', '10000')).toMatchObject({ airlineBase: 10000, supplierPayable: 15045, quoted: 15000, margin: -45 });
  });

  it('explains gaps and exceptions in the list', () => {
    expect(margin(trip('Q3', 'JED', 'DAC'), {})?.notes).toEqual(['The list shows no Inbound commission for Q3, so 0% is used.']);
    expect(margin(trip('Q4', 'DAC', 'PVG'), {})?.notes).toEqual(['The list says: 7% Except infant.']);
    expect(margin(trip('Q5', 'DAC', 'AMM'), {})?.notes).toContain('Q5 is marked Deactive in the commission list.');
    expect(margin(trip('QQ', 'DAC', 'DXB'), {})).toMatchObject({
      airline: 'QQ', commissionPercent: 0, notes: ['QQ is not in the commission list. Type its commission.'],
    });
  });

  it('reads the commission sheet by its headings', () => {
    const sheet = readCommissionSheet([
      ['AIRLINE COMMISSION AND MARKUP LIST'],
      [],
      ['Airline', 'Status', 'Flight Type', 'Commission - Inbound', 'Commission - Outbound', 'Commission - SOTO', 'Markup - Inbound', 'Markup - Outbound', 'Markup - SOTO'],
      ['Q4', 'Active', 'International', '0%', '7% (Except infant)', '0%', '0%', '0%', '0%'],
      ['Q3', 'Active', 'International', '-', 0.07, '-', '0%', '0%', '0%'],
      ['Q5', 'Deactive', 'International', '0%', '0%', '0%', '10%', '10%', '10%'],
    ]);
    expect(sheet.rows.map((row) => [row.airline, row.active, row.commission.outbound, row.commission.inbound.percent, row.markup.soto.percent])).toEqual([
      ['Q4', true, { percent: 7, note: 'Except infant' }, 0, 0],
      ['Q3', true, { percent: 7, note: '' }, null, 0],
      ['Q5', false, { percent: 0, note: '' }, 0, 10],
    ]);
    expect(() => readCommissionSheet([['Nothing here']])).toThrow(/Airline/);
  });

  it('locks a list so only the right password opens it', async () => {
    const locked = await lock(list, 'test password only');
    // Locked text has no spaces, so a phrase from the list can only appear if it leaked.
    expect(JSON.stringify(locked)).not.toContain('Except infant');
    expect(await unlock(locked, 'test password only')).toEqual(list);
    expect(await unlock(locked, 'a different password')).toBeNull();
  }, 30_000);
});
