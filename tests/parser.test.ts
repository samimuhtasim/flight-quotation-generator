import { describe, expect, it } from 'vitest';
import { applyReview, findOverwrites, journeyNumbers, listCorrections } from '../src/ocr/applyReview';
import { buildReview } from '../src/ocr/itineraryParser';
import { findBlockers, setScalar, setSegmentField, setSegmentJourney, withYear } from '../src/ocr/reviewModel';
import { pageFromText } from '../src/ocr/textLayout';
import { createQuotation } from '../src/lib/quotationFactory';
import { formatQuotation } from '../src/lib/quotationFormatter';
import { findFormattingViolations } from '../src/lib/textRules';
import type { ImageCategory, OcrPage, ReviewModel } from '../src/types/ocr';

const TODAY = '2026-11-01';
const page = (text: string, id: string, category: ImageCategory | null = null): OcrPage => pageFromText(text, id, category);
const review = (...pages: (string | OcrPage)[]) =>
  buildReview(pages.map((item, index) => (typeof item === 'string' ? page(item, `img${index + 1}`) : item)), TODAY);

/** "DAC DXB 2026-12-05 01:00 2026-12-05 04:25 departure" */
const flights = (model: ReviewModel) => model.segments.map(({ fields, direction }) => [
  fields.originCode.value, fields.destinationCode.value, fields.departureDate.value, fields.departureTime.value,
  fields.arrivalDate.value, fields.arrivalTime.value, direction,
].join(' '));
const fill = (model: ReviewModel) => applyReview(createQuotation(), model, { flights: 'replace', keep: new Set() });

describe('GDS lines', () => {
  it('reads the formats in the brief and uses the next date on the calendar when no year is shown', () => {
    const model = review('1 CX 662 Q 24DEC DAC HKG 2315 0445+1');
    expect(model.needsYear).toBe(false);
    expect(model.year).toBe(2026);
    expect(findBlockers(model)).toEqual([]);
    expect(flights(model)).toEqual(['DAC HKG 2026-12-24 23:15 2026-12-25 04:45 departure']);
    expect(flights(withYear(model, 2027))).toEqual(['DAC HKG 2027-12-24 23:15 2027-12-25 04:45 departure']);
    expect(review('1 CX 662 Q 24OCT DAC HKG 2315 0445+1').year).toBe(2027);
    expect(model.segments[0].fields.airline.value).toBe('Cathay Pacific');
    expect(flights(withYear(review('1 TG 340 V 14DEC DAC BKK 0200 0530'), 2026))).toEqual(['DAC BKK 2026-12-14 02:00 2026-12-14 05:30 departure']);
  });

  it.each([
    ['Sabre', ' 1 CX 662Q 24DEC 4 DACHKG HK2  1115P  445A  25DEC 5 /E'],
    ['Galileo', ' 1. CX  662 Q  24DEC DACHKG HK2  2315 #0445  O          E TH'],
    ['Amadeus', '  1  CX 662 Q 24DEC 4*DACHKG HK2    2  2315 0445+1  77W E 0 M'],
    ['Amadeus with a date', '  1  CX 662 Q 24DEC 4 DACHKG HK2       2315 0445   25DEC  E  CX/ABC123'],
  ])('reads %s', (_, line) => {
    expect(flights(withYear(review(line), 2026))).toEqual(['DAC HKG 2026-12-24 23:15 2026-12-25 04:45 departure']);
  });

  it('keeps a printed year and forgives a digit read as a letter', () => {
    expect(flights(review('1 TG 340 V 14DEC26 DACBKK HK1 0200 0530'))).toEqual(['DAC BKK 2026-12-14 02:00 2026-12-14 05:30 departure']);
    const model = withYear(review('1 QR 639 N 020EC D0HDAC HK1 0200 0930'), 2026);
    expect(flights(model)).toEqual(['DOH DAC 2026-12-02 02:00 2026-12-02 09:30 departure']);
    expect(model.segments[0].fields.originCode.confidence).toBe('review');
  });

  it('groups connecting flights and splits the return, whatever the line order', () => {
    const model = withYear(review(
      '4 QR 640 N 17JAN DOHDAC HK1 0110 0905\n1 QR 639 N 20DEC DACDOH HK1 0345 0645',
      '3 QR 004 N 16JAN LHRDOH HK1 1435 2355\n2 QR 003 N 20DEC DOHLHR HK1 0800 1235',
    ), 2026);
    expect(flights(model)).toEqual([
      'DAC DOH 2026-12-20 03:45 2026-12-20 06:45 departure', 'DOH LHR 2026-12-20 08:00 2026-12-20 12:35 departure',
      'LHR DOH 2027-01-16 14:35 2027-01-16 23:55 return', 'DOH DAC 2027-01-17 01:10 2027-01-17 09:05 return',
    ]);
    expect(model.tripType.value).toBe('round-trip');
  });

  const GRAPHICAL = `1 ET   319   T   30JAN SAT   NBO ADD   SS1   5:25 PM   7:25 PM
2 ET   680   T   30JAN SAT   ADD DAC   SS1 11:50 PM   10:05 AM   +1
3 ET   681   T   09FEB TUE   DAC ADD   SS1 2:20 PM   7:05 PM
4 ET   308   T   09FEB TUE   ADD NBO   SS1 11:35 PM   1:55 AM   +1`;
  const GRAPHICAL_FLIGHTS = [
    'NBO ADD 2027-01-30 17:25 2027-01-30 19:25 departure', 'ADD DAC 2027-01-30 23:50 2027-01-31 10:05 departure',
    'DAC ADD 2027-02-09 14:20 2027-02-09 19:05 return', 'ADD NBO 2027-02-09 23:35 2027-02-10 01:55 return',
  ];

  it('reads weekday names and 12 hour times, and takes the year from the weekdays', () => {
    const model = review(GRAPHICAL);
    expect(findBlockers(model)).toEqual([]);
    expect(flights(model)).toEqual(GRAPHICAL_FLIGHTS);
    expect(model.tripType.value).toBe('round-trip');
    expect(model.segments.map((segment) => segment.fields.flightNumber.value)).toEqual(['ET 319', 'ET 680', 'ET 681', 'ET 308']);
    expect(model.segments.every((segment) => segment.fields.airline.value === 'Ethiopian Airlines')).toBe(true);
    expect(model.segments.map((segment) => segment.fields.originCity.value)).toEqual(['Nairobi', 'Addis Ababa', 'Dhaka', 'Addis Ababa']);
  });

  it('never takes a weekday for an airport, and forgives a line number read as a letter', () => {
    expect(flights(review(GRAPHICAL.replace('1 ET', 'TET').replace('4 ET', 'IET')))).toEqual(GRAPHICAL_FLIGHTS);
    expect(flights(review('1 ET 680 T 30JAN SAT ADDDAC SS1 2350 1005+1'))).toEqual(['ADD DAC 2027-01-30 23:50 2027-01-31 10:05 departure']);
    expect(flights(review('1 ET 680 T 30JAN SAT ADD DAC SS1 23:50 10:05 +1'))).toEqual(['ADD DAC 2027-01-30 23:50 2027-01-31 10:05 departure']);
  });

  it.each([
    ['Sabre', ` 1.1DOE/JOHN MR
 1 ET 319T 30JAN 6 NBOADD SS1   525P  725P /DCET /E
 2 ET 680T 30JAN 6 ADDDAC SS1  1150P 1005A  31JAN 7 /DCET /E
 3 ET 681T 09FEB 2 DACADD SS1   220P  705P /DCET /E
 4 ET 308T 09FEB 2 ADDNBO SS1  1135P  155A  10FEB 3 /DCET /E
TKT/TIME LIMIT
  1.TAW/`],
    ['Galileo', ` 1. ET   319 T  30JAN NBOADD HK1   525P  725P O*         SA   E
 2. ET   680 T  30JAN ADDDAC HK1  1150P #1005A O*        SA   E
 3. ET   681 T  09FEB DACADD HK1   220P  705P O*         TU   E
 4. ET   308 T  09FEB ADDNBO HK1  1135P #155A O*         TU   E`],
    ['copied with tabs', GRAPHICAL.replace(/ {3}/g, '\t')],
  ])('reads pasted %s text, both ways from one paste', (_, text) => {
    const model = review(page(text.replace(/\t/g, '    '), 'paste'));
    expect(flights(model)).toEqual(GRAPHICAL_FLIGHTS);
    expect(findBlockers(model)).toEqual([]);
    expect(model.categories.paste).toEqual({ category: 'flights', automatic: true });
  });

  it('works out each direction when told only that a screenshot has flights', () => {
    expect(flights(review(page(GRAPHICAL, 'img1', 'flights')))).toEqual(GRAPHICAL_FLIGHTS);
    // Told every flight is a departure, it believes that.
    expect(review(page(GRAPHICAL, 'img1', 'departure')).segments.every((segment) => segment.direction === 'departure')).toBe(true);
  });

  it('numbers multi city flights the way the quotation does, and lets a flight join the one before', () => {
    const model = review(`1 EK 585 Y 05MAR27 DACDXB HK1 0110 0430
2 EK 001 Y 05MAR27 DXBLHR HK1 0745 1215
3 BA 117 Y 12MAR27 LHRJFK HK1 0820 1100
4 EK 202 Y 20MAR27 JFKDXB HK1 2300 1940+1
5 EK 586 Y 23MAR27 DXBDAC HK1 0300 0930`);
    expect(model.tripType.value).toBe('multi-city');
    expect(journeyNumbers(model)).toEqual([1, 1, 2, 3, 4]);
    const joined = setSegmentJourney(model, model.segments[4].id, 'same');
    expect(journeyNumbers(joined)).toEqual([1, 1, 2, 3, 3]);
    const output = formatQuotation(fill(joined), 'none');
    expect(output).toContain('Flight 3\n20th March departure from New York');
    expect(output).not.toContain('Flight 4');
  });

  it('keeps the year open when one weekday does not fit the others', () => {
    // 09FEB is a Tuesday in 2027. Read as SUN it would land in another year, so no weekday is trusted.
    const model = review(GRAPHICAL.replace('09FEB TUE   DAC', '09FEB SUN   DAC'));
    expect(model.segments.map((segment) => segment.fields.departureDate.value?.slice(0, 4))).toEqual(['2027', '2027', '2027', '2027']);
    expect(findBlockers(model)).toContain('Check 1 date that does not match the weekday shown.');
  });

  it('asks for the arrival date when nothing marks an overnight flight', () => {
    const model = withYear(review('1 CX 662 Q 24DEC DAC HKG 2315 0445'), 2026);
    expect(model.segments[0].fields.arrivalDate).toMatchObject({ value: null, confidence: 'missing' });
  });
});

const CARD = `Departure Flight
US-Bangla Airlines   BS 205
10:45 AM              2h 40m             12:55 PM
DAC                   Non-stop           MAA
Dhaka                                    Chennai
Fri, 13 Nov 2026                         Fri, 13 Nov 2026`;

const TIMELINE = `Return
Sat, 17 Jan 2027
7:50 PM   Kuala Lumpur (KUL)
          Kuala Lumpur International Airport, Terminal 1
          Travel time: 4h 05m
9:55 PM   Dhaka (DAC)
          Hazrat Shahjalal International Airport
Malaysia Airlines   MH 196   Economy`;

describe('visual flight cards', () => {
  it('reads a side by side card', () => {
    const model = review(CARD);
    expect(flights(model)).toEqual(['DAC MAA 2026-11-13 10:45 2026-11-13 12:55 departure']);
    const { fields } = model.segments[0];
    expect(fields.airline.value).toBe('US Bangla Airlines');
    expect(fields.flightNumber.value).toBe('BS 205');
    expect(fields.originCity.value).toBe('Dhaka');
    expect(model.needsYear).toBe(false);
    expect(Object.values(fields).filter((field) => field.value && field.confidence !== 'high')).toEqual([]);
  });

  it('reads a vertical timeline and its direction', () => {
    const model = review(TIMELINE);
    expect(flights(model)).toEqual(['KUL DAC 2027-01-17 19:50 2027-01-17 21:55 return']);
    expect(model.segments[0].fields.arrivalDate.confidence).toBe('review');
    expect(model.segments[0].fields.flightNumber.value).toBe('MH 196');
    expect(model.segments[0].fields.departureTerminal.value).toBe('1');
  });

  it('reads two connecting flights on one screenshot without using the layover', () => {
    const model = review(`Emirates
01:00   DAC  Dhaka                Sat, 5 Dec 2026
04:25   DXB  Dubai                Sat, 5 Dec 2026
EK 587
Layover 2h 45m in Dubai (02:45)
07:10   DXB  Dubai                Sat, 5 Dec 2026
11:15   MAN  Manchester           Sat, 5 Dec 2026
EK 017`);
    expect(flights(model)).toEqual([
      'DAC DXB 2026-12-05 01:00 2026-12-05 04:25 departure', 'DXB MAN 2026-12-05 07:10 2026-12-05 11:15 departure',
    ]);
    expect(model.segments.map((segment) => segment.fields.flightNumber.value)).toEqual(['EK 587', 'EK 017']);
  });

  it('keeps flight numbers as printed and still recognises the same flight', () => {
    const model = review(
      'EK 017   Emirates\n07:10        11:15\nDXB          MAN\n5 Dec 2026',
      'EK 17   Emirates\n07:10        11:15\nDXB          MAN\n5 Dec 2026',
    );
    expect(model.segments).toHaveLength(1);
    expect(model.segments[0].fields.flightNumber).toMatchObject({ value: 'EK 017', confidence: 'high' });
  });

  it('reads a next day marker on a 24 hour card', () => {
    const model = review(`MH 197   Malaysia Airlines
22:55        04:55 +1
DAC          KUL
20 Dec 2026`);
    expect(flights(model)).toEqual(['DAC KUL 2026-12-20 22:55 2026-12-21 04:55 departure']);
  });

  it('keeps the wording of a condition that mentions a charge', () => {
    const texts = (text: string) => review(text).conditions.map((condition) => condition.text);
    expect(texts('Refundable with fee')).toEqual(['Refundable with fee.']);
    expect(texts('Changeable before departure only')).toEqual(['Changeable before departure only.']);
    expect(texts('Non-refundable')).toEqual(['Non-refundable.']);
  });

  it('says so when a screenshot holds only part of a flight', () => {
    const model = review(page('Departure Flight\n07:10 AM\nDXB\nDubai\nEconomy', 'cut.png'));
    expect(model.segments).toEqual([]);
    expect(model.notes).toEqual(['Only part of a flight could be read on cut.png. Add that flight by hand, or use a clearer screenshot.']);
  });

  it('works the year out from the weekday on a card', () => {
    const model = review(CARD.replaceAll(' 2026', ''));
    expect(model.needsYear).toBe(false);
    expect(model.segments[0].fields.departureDate.value).toBe('2026-11-13');
    expect(findBlockers(model)).toEqual([]);
  });

  it('does not take everyday words for airport codes', () => {
    expect(review(`BDT 19,000 PER PAX
CHECK IN OPENS 10:45 AM 12:55 PM
MAN AND BUS`).segments).toEqual([]);
  });
});

describe('several screenshots as one quotation', () => {
  const pages = [
    'Baggage Allowance\nCabin baggage     1 Pc x 7 Kg per passenger\nChecked baggage   30 Kg per passenger',
    'Fare Summary\nTravellers   2 Adults\nTotal fare   BDT 221,340\nDiscount   - BDT 6,340\nYou pay   BDT 215,000',
    '3 EK 004 Q 20DEC LHRDXB HK2 1550 #0240\n4 EK 586 Q 21DEC DXBDAC HK2 0430 1055',
    '2 EK 017 Q 05DEC DXBMAN HK2 0710 1115',
    '1 EK 587 Q 05DEC DACDXB HK2 0100 0425',
  ];

  it('orders flights, finds the open jaw and classifies each image', () => {
    const model = withYear(review(...pages), 2026);
    expect(flights(model)).toEqual([
      'DAC DXB 2026-12-05 01:00 2026-12-05 04:25 departure', 'DXB MAN 2026-12-05 07:10 2026-12-05 11:15 departure',
      'LHR DXB 2026-12-20 15:50 2026-12-21 02:40 return', 'DXB DAC 2026-12-21 04:30 2026-12-21 10:55 return',
    ]);
    expect(model.tripType.value).toBe('open-jaw');
    expect(Object.values(model.categories).map((item) => item.category)).toEqual(['baggage', 'fare', 'return', 'departure', 'departure']);
  });

  it('fills the same form that manual entry uses and passes the house style', () => {
    const model = withYear(review(...pages), 2026);
    expect(findBlockers(model)).toEqual([]);
    const quotation = fill(model);
    expect(quotation.passengers.adults).toBe(2);
    expect(quotation.fares[0]).toMatchObject({ regularTotal: 221340, discountedTotal: 215000 });
    expect(quotation.baggage.sameBothWays).toBe(true);
    const output = formatQuotation(quotation, 'none');
    expect(findFormattingViolations(output)).toEqual([]);
    expect(output).toContain('DAC - MAN / LHR - DAC\nEmirates\n2 Adults');
    expect(output).toContain('* Cabin baggage: 1 Pc x 7Kg per passenger.\n* Checked baggage: 30Kg per passenger.');
    expect(output).toContain('BDT 221,340 (Before discount | BDT 110,670 per pax)');
  });

  it('reports a conflict, blocks confirming, and accepts the choice', () => {
    const model = review('Total fare BDT 138,988', 'Total fare BDT 135,988', CARD, CARD.replace('10:45 AM', '11:45 AM'));
    expect(model.segments).toHaveLength(1);
    expect(model.segments[0].fields.departureTime.conflict?.map((item) => item.value)).toEqual(['10:45', '11:45']);
    expect(model.scalars.regularTotal.conflict?.map((item) => item.value)).toEqual([138988, 135988]);
    expect(findBlockers(model)).toEqual(['Settle 2 values the screenshots disagree on.']);
    const settled = setScalar(setSegmentField(model, model.segments[0].id, 'departureTime', '10:45'), 'regularTotal', 138988);
    expect(findBlockers(settled)).toEqual([]);
    expect(fill(settled).segments[0].departureTime).toBe('10:45');
  });

  it('merges the same flight seen twice', () => {
    expect(review(CARD, CARD).segments).toHaveLength(1);
  });

  it('warns before replacing form values and keeps the ones the user keeps', () => {
    const first = fill(review(CARD, 'Checked baggage 30 Kg\nCabin baggage 7 Kg', 'Total fare BDT 39,140\n2 Adults'));
    first.baggage.departure.checked.weightKg = 35;
    const next = review('Checked baggage 20 Kg', 'Total fare BDT 39,140');
    expect(findOverwrites(first, next).map((item) => [item.key, item.current, item.scanned])).toEqual([['departureCheckedWeight', 35, 20]]);
    const merged = applyReview(first, next, { flights: 'keep', keep: new Set(['departureCheckedWeight']) });
    expect(merged.baggage.departure.checked.weightKg).toBe(35);
    expect(merged.segments).toEqual(first.segments);
  });

  it('lists manual corrections made after a scan', () => {
    const populated = fill(review(CARD));
    const current = structuredClone(populated);
    current.segments[0].departureTime = '11:00';
    expect(listCorrections(populated, current)).toEqual([{ label: 'Flight 1 departure time', scanned: '10:45', corrected: '11:00' }]);
  });
});

describe('baggage, fares and conditions', () => {
  const value = (model: ReviewModel, key: keyof ReviewModel['scalars']) => model.scalars[key].value;

  it('reads a baggage table with separate departure and return columns', () => {
    const model = withYear(review('1 TG 340 V 14DEC DACBKK HK1 0200 0530\n2 TG 339 V 20DEC BKKDAC HK1 2230 0005+1',
      `Baggage       Departure      Return
Cabin         7 Kg           10 Kg
Checked       30 Kg          2 x 23 Kg`), 2026);
    expect(['departureCabinWeight', 'returnCabinWeight', 'departureCheckedWeight', 'returnCheckedWeight', 'returnCheckedPieces', 'departureCheckedPieces']
      .map((key) => value(model, key as 'returnCheckedPieces'))).toEqual([7, 10, 30, 23, 2, null]);
    expect(fill(model).baggage.sameBothWays).toBe(false);
  });

  it('reads labels above values, and routes beside them', () => {
    const stacked = review(`Cabin             Check-in
7 Kg              1 Pc x 23 Kg`);
    expect([value(stacked, 'departureCabinWeight'), value(stacked, 'departureCheckedPieces'), value(stacked, 'departureCheckedWeight')]).toEqual([7, 1, 23]);
    const routed = review('1 TG 340 V 14DEC26 DACBKK HK1 0200 0530\n2 TG 339 V 20DEC26 BKKDAC HK1 2230 0005+1',
      'DAC - BKK   Checked 30 Kg\nBKK - DAC   Checked 40 Kg');
    expect([value(routed, 'departureCheckedWeight'), value(routed, 'returnCheckedWeight')]).toEqual([30, 40]);
  });

  it('fills both directions but asks for a check when the direction is not shown', () => {
    const model = review('1 TG 340 V 14DEC26 DACBKK HK1 0200 0530\n2 TG 339 V 20DEC26 BKKDAC HK1 2230 0005+1', 'Checked baggage 30 Kg');
    expect(model.scalars.returnCheckedWeight).toMatchObject({ value: 30, confidence: 'review' });
    expect(value(model, 'departureCabinWeight')).toBeNull();
  });

  it('tells totals from per passenger fares', () => {
    const model = review(`2 Adults
BDT 138,988 (Before discount | BDT 69,494 per pax)
BDT 135,000 (After discount | Cash / NPSB Bank Transfer | BDT 67,500 per pax)`);
    expect(['regularTotal', 'discountedTotal', 'regularPerPassenger', 'discountedPerPassenger'].map((key) => value(model, key as 'regularTotal')))
      .toEqual([138988, 135000, 69494, 67500]);
    expect(fill(model).fares[0].regularPerPassengerOverride).toBeNull();
  });

  it('ignores base fare and taxes, and offers a total from a per passenger fare', () => {
    const taxed = review('Base Fare   BDT 100,000\nTaxes   BDT 38,988\nGrand Total   BDT 1,38,988');
    expect(value(taxed, 'regularTotal')).toBe(138988);
    expect(value(taxed, 'discountedTotal')).toBeNull();
    const each = review('2 Adults\nFare BDT 19,000 per person');
    expect(value(each, 'regularTotal')).toBeNull();
    expect(each.scalars.regularTotal.suggestion?.value).toBe(38000);
  });

  it('reads passengers, cabin and conditions', () => {
    const model = review(`Passengers: 2 Adults, 1 Child, 1 Infant
Cabin Class: Business
Non-Refundable
Date change permitted with a fee of BDT 5,000
Fare valid until 18 Dec 2026, 6:00 PM`);
    expect([value(model, 'adults'), value(model, 'children'), value(model, 'infants'), value(model, 'cabinClass')]).toEqual([2, 1, 1, 'Business']);
    expect(model.conditions.map((condition) => [condition.conditionId, condition.text])).toEqual([
      ['nonrefundable', 'Non-refundable.'],
      ['changeable', 'Date change permitted with a fee of BDT 5,000.'],
      ['fareValidity', 'Fare valid until 18 Dec 2026, 6:00 PM.'],
    ]);
    expect(model.segments).toEqual([]);
  });

  it('says when a screenshot had nothing useful', () => {
    expect(review('lorem ipsum').notes).toHaveLength(1);
  });

  it('limits a screenshot to the kind the user picked', () => {
    const model = review(page(`${CARD}\nTotal BDT 10,000`, 'a', 'fare'));
    expect(model.segments).toEqual([]);
    expect(value(model, 'regularTotal')).toBe(10000);
    expect(flights(review(page(CARD.replace('Departure Flight', ''), 'a', 'return')))[0]).toMatch(/return$/);
  });
});
