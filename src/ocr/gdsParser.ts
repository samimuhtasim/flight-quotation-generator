/**
 * Reads availability and PNR lines from Sabre, Galileo and Amadeus.
 *
 *   1 CX 662 Q 24DEC DAC HKG 2315 0445+1
 *   1 CX 662Q 24DEC 4 DACHKG HK2  1115P  445A  25DEC 5 /E      Sabre
 *   1. CX  662 Q  24DEC DACHKG HK2  2315 #0445  O       E TH    Galileo
 *   1  CX 662 Q 24DEC 4*DACHKG HK2    2  2315 0445+1  77W E 0   Amadeus
 */
import { findAirlineByCode } from '../lib/airlineLookup';
import { findAirport } from '../lib/airportLookup';
import { formatTime12, makeTime } from '../lib/timeFormatter';
import type { OcrPage, ReviewField } from '../types/ocr';
import { emptyFields, oddMinutes, readField, sourceOf, type RawSegment } from './rawSegment';
import { dateValue, monthNumber } from './tokens';

const HEAD = /^[^A-Z0-9]*(?:\d{1,2}[.)]?\s*)??([A-Z][A-Z0-9]|\d[A-Z])\s?(\d{1,4})\s?([A-Z])?\s?(\d{1,2})\s?([A-Z0-9]{3})(\d{2})?(?![A-Z0-9])\s*(.*)$/;
const CLOCK = /([#*-])?\s?(?<![\d])(\d{3,4})\s?([APNM](?![A-Z0-9]))?(?!\d)\s?(?:([+-])\s?(\d)(?!\d))?/g;

const lettersOnly = (code: string) => code.replace(/0/g, 'O').replace(/1/g, 'I').replace(/5/g, 'S').replace(/8/g, 'B');

/** GDS screens print the weekday as 1 (Monday) to 7 (Sunday) or as two letters. 0 is Sunday here. */
function weekdayFrom(text: string): number | null {
  const digit = /^\s*([1-7])(?!\d)/.exec(text);
  if (digit) return Number(digit[1]) % 7;
  const index = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'].indexOf(/^\s*([A-Z]{2})(?![A-Z0-9])/.exec(text)?.[1] ?? '');
  return index === -1 ? null : index;
}

interface AirportPair { from: string; to: string; end: number; corrected: boolean }

function findAirportPair(text: string): AirportPair | null {
  let unknown: AirportPair | null = null;
  const pattern = /(?<![A-Z0-9])([A-Z0-9]{3})\s?[-/]?\s?([A-Z0-9]{3})(?![A-Z0-9])/g;
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    pattern.lastIndex = match.index + 1;
    const [rawFrom, rawTo] = [match[1], match[2]];
    if (![rawFrom, rawTo].every((code) => code.replace(/\d/g, '').length >= 2)) continue;
    const [from, to] = [lettersOnly(rawFrom), lettersOnly(rawTo)];
    const pair = { from, to, end: match.index + match[0].length, corrected: from !== rawFrom || to !== rawTo };
    if (findAirport(from) && findAirport(to)) return pair;
    if (!pair.corrected) unknown ??= pair;
  }
  return unknown;
}

function gdsTime(digits: string, letter: string | undefined): string | null {
  if (digits.length === 3 && !letter) return null;
  let hour = Number(digits.slice(0, -2));
  const minute = Number(digits.slice(-2));
  if (letter) {
    if (hour < 1 || hour > 12) return null;
    hour = (hour % 12) + (letter === 'P' || letter === 'N' ? 12 : 0);
  }
  return makeTime(hour, minute);
}

/** Returns the flights found and the rows they came from, so other parsers can skip them. */
export function parseGdsRows(page: OcrPage): { segments: RawSegment[]; usedRows: Set<number> } {
  const segments: RawSegment[] = [];
  const usedRows = new Set<number>();

  page.rows.forEach((row, rowIndex) => {
    // A zero with a mark through it can still come back as @ or a slashed O.
    const unclear = /[@\u00d8\u00f8]/.test(row.text);
    const line = row.text.replace(/[@\u00d8\u00f8]/g, '0').replace(/\s+/g, ' ').trim().toUpperCase();
    const head = HEAD.exec(line);
    if (!head) return;
    const [, airlineCode, flightDigits, , day, monthText, year, rest] = head;
    const month = monthNumber(monthText);
    const airports = findAirportPair(rest);
    if (!month || !airports) return;
    const date = dateValue(Number(day), month, year);
    if (!date) return;

    const tail = rest.slice(airports.end).replace(/\b[A-Z]{2}\s?\d{1,2}(?!\d)/g, ' ');
    // An unreadable time keeps its place, so an arrival time never slides into the departure.
    const clocks = [...tail.matchAll(CLOCK)]
      .filter((match) => match[2].length === 4 || match[3])
      .slice(0, 2)
      .map((match) => ({ match, time: gdsTime(match[2], match[3]) }));
    const source = sourceOf(page, row.text.trim());
    const weakest = Math.min(...row.words.map((word) => word.confidence));
    const read = (value: string, note?: string) => readField(value, weakest, source, note);
    const unclearNote = unclear ? 'A digit in this line was hard to read. Check it.' : undefined;
    const readClock = ({ match, time }: (typeof clocks)[number]): ReviewField<string> => {
      if (time) return read(time, unclearNote ?? oddMinutes(time));
      const likely = /^1[689]/.test(match[2]) ? gdsTime(`10${match[2].slice(2)}`, match[3]) : null;
      return {
        value: null, confidence: 'missing', source, note: `Read as ${match[2]}${match[3] ?? ''}, which is not a time.`,
        ...(likely ? { suggestion: { value: likely, label: `Use ${formatTime12(likely)}` } } : {}),
      };
    };
    const airline = findAirlineByCode(airlineCode);
    const fields = emptyFields();

    fields.flightNumber = read(`${airlineCode} ${flightDigits}`);
    fields.airline = airline
      ? read(airline.name)
      : { value: null, confidence: 'missing', source, note: `Airline code ${airlineCode} is not in the list.` };
    for (const [end, code] of [['origin', airports.from], ['destination', airports.to]] as const) {
      const airport = findAirport(code);
      const note = !airport ? `Airport code ${code} is not in the list. Add the city.`
        : airports.corrected ? 'A character was corrected. Check the code.' : undefined;
      fields[`${end}Code`] = read(code, note);
      if (airport) fields[`${end}City`] = read(airport.city, note);
    }
    fields.departureDate = { ...read(date, unclearNote), partial: date };
    const weekday = weekdayFrom(rest.slice(0, airports.end - 6));

    let arrivalOffset: number | null = null;
    const [departure, arrival] = clocks;
    if (departure) fields.departureTime = readClock(departure);
    if (arrival) {
      fields.arrivalTime = readClock(arrival);
      const [, prefix, , , sign, days] = arrival.match;
      const after = tail.slice(arrival.match.index! + arrival.match[0].length);
      const explicit = /^\W*(?:[A-Z]{1,2}\s)?(\d{1,2})\s?([A-Z0-9]{3})(\d{2})?(?![A-Z0-9])/.exec(after);
      const explicitMonth = explicit && monthNumber(explicit[2]);
      const explicitDate = explicitMonth ? dateValue(Number(explicit[1]), explicitMonth, explicit[3]) : null;
      if (explicitDate) fields.arrivalDate = { ...read(explicitDate), partial: explicitDate };
      else if (days) arrivalOffset = Number(days) * (sign === '-' ? -1 : 1);
      else if (prefix) arrivalOffset = { '#': 1, '*': 2, '-': -1 }[prefix] ?? 0;
      else if (departure.time && arrival.time && arrival.time > departure.time) arrivalOffset = 0;
      if (arrivalOffset !== null) fields.arrivalDate = { ...read(date), partial: date };
      else if (!explicitDate) {
        fields.arrivalDate = {
          value: null, confidence: 'missing', source,
          note: departure.time && arrival.time
            ? 'It lands earlier on the clock than it departs, with no next day marker. Choose the arrival date.'
            : 'One of the times was not readable. Choose the arrival date.',
        };
      }
    }
    usedRows.add(rowIndex);
    segments.push({
      id: `${page.imageId}:g${rowIndex}`, direction: null, weekday, fields, arrivalOffset, source,
    });
  });
  return { segments, usedRows };
}