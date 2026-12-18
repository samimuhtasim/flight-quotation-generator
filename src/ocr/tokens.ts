/** Recognises dates, times, airports and flight numbers inside OCR rows. */
import { findAirlineByCode } from '../lib/airlineLookup';
import { findAirport, findAirportByName, fold } from '../lib/airportLookup';
import { daysInMonth, makeDate } from '../lib/dateFormatter';
import { makeTime } from '../lib/timeFormatter';
import type { OcrRow } from '../types/ocr';
import { locate, type Mention } from './textLayout';

export const MONTH_PATTERN = 'JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC';
const MONTH_CODES = MONTH_PATTERN.split('|');
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

/** Month number from a three letter code, forgiving the digit for letter swaps OCR makes. */
export function monthNumber(text: string): number | null {
  const code = text.slice(0, 3).toUpperCase().replace(/0/g, 'O').replace(/1/g, 'I').replace(/5/g, 'S').replace(/8/g, 'B');
  const index = MONTH_CODES.indexOf(code);
  if (index !== -1) return index + 1;
  // JUN read as JUI and JAN as IAN leave no safe guess, so anything else stays unread.
  return { DFC: 12, OEC: 12, '0EC': 12, N0V: 11 }[code] ?? null;
}

export interface DateValue {
  /** `YYYY-MM-DD`, or `--MM-DD` when the screenshot shows no year. */
  date: string;
  weekday: number | null;
  /** Day and month could be the other way round, as in 05/06/2027. */
  ambiguous: boolean;
}

export const hasYear = (date: string): boolean => /^\d{4}-/.test(date);

/** Builds a date, or a year free date, or null when the day does not exist. */
export function dateValue(day: number, month: number, year: string | undefined): string | null {
  if (year) return makeDate(year.length === 2 ? 2000 + Number(year) : Number(year), month, day);
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(2024, month)) return null;
  return `--${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

const LONG_MONTH = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const YEAR = "(?:[\\s,./'\\u2019-]{0,3}(20[2-4]\\d|2[4-9]|3\\d)(?![\\d:.,]|\\s?(?:kg|min|h\\b|am\\b|pm\\b)))?";
const WEEKDAY = '(?:(sun|mon|tue|wed|thu|fri|sat)[a-z]*[\\s,.]{1,3})?';
const DAY_FIRST = new RegExp(`${WEEKDAY}\\b(\\d{1,2})(?:st|nd|rd|th)?[\\s,./-]{0,3}(?:of\\s)?${LONG_MONTH}\\b\\.?${YEAR}`, 'gi');
const MONTH_FIRST = new RegExp(`${WEEKDAY}\\b${LONG_MONTH}\\.?[\\s,-]{1,2}(\\d{1,2})(?:st|nd|rd|th)?(?![\\d:])${YEAR}`, 'gi');
const ISO = /\b(20\d{2})-(\d{2})-(\d{2})\b/g;
const NUMERIC = /(?<![\d/.-])(\d{1,2})([/.-])(\d{1,2})\2(20\d{2}|\d{2})(?![\d/])/g;

export function findDates(rows: OcrRow[]): Mention<DateValue>[] {
  const found: Mention<DateValue>[] = [];
  rows.forEach((row, index) => {
    const taken: [number, number][] = [];
    const add = (match: RegExpMatchArray, date: string | null, weekday: string | undefined, ambiguous = false) => {
      const start = match.index!;
      const end = start + match[0].length;
      if (!date || taken.some(([from, to]) => start < to && end > from)) return;
      taken.push([start, end]);
      found.push(locate(rows, index, start, end, {
        date, ambiguous, weekday: weekday ? WEEKDAYS.indexOf(weekday.toLowerCase().slice(0, 3)) : null,
      }));
    };
    for (const match of row.text.matchAll(ISO)) add(match, dateValue(Number(match[3]), Number(match[2]), match[1]), undefined);
    for (const match of row.text.matchAll(DAY_FIRST)) add(match, dateValue(Number(match[2]), monthNumber(match[3])!, match[4]), match[1]);
    for (const match of row.text.matchAll(MONTH_FIRST)) add(match, dateValue(Number(match[3]), monthNumber(match[2])!, match[4]), match[1]);
    for (const match of row.text.matchAll(NUMERIC)) {
      const [first, second] = [Number(match[1]), Number(match[3])];
      if (second > 12) add(match, dateValue(second, first, match[4]), undefined);
      else add(match, dateValue(first, second, match[4]), undefined, first <= 12 && first !== second);
    }
  });
  return found.sort(readingOrder);
}

const readingOrder = (a: Mention<unknown>, b: Mention<unknown>) => a.row - b.row || a.x0 - b.x0;

export interface TimeValue {
  time: string;
  /** Days after departure shown beside the time, as in "+1". Null when nothing is shown. */
  dayOffset: number | null;
  /** Other times on the screenshot say AM or PM and this one does not. */
  unclear: boolean;
}

const TIME = /(?<![\d:.,+-])(\d{1,2})\s?([:.;])\s?(\d{2})(?![\d:]|\.\d|\s?kg)\s*(am|pm|a\.m\.?|p\.m\.?)?/gi;
const DAY_OFFSET = /^\s*[([]?\s*(?:[+*]\s?([1l2])\b|(next\s+day))/i;
/** Rows about how long something takes, or when a fare runs out, hold no flight times. */
const NOT_FLIGHT_TIME = /duration|lay\s?over|transit|stop\s?over|travel\s+time|flight\s+time|valid|expir|deadline|time\s?limit|hold\s+until|issued|booked\s+on|last\s+updated|office\s+hours/i;

export function findTimes(rows: OcrRow[]): Mention<TimeValue>[] {
  const found: Mention<TimeValue>[] = [];
  let usesMeridiem = false;
  rows.forEach((row, index) => {
    for (const match of row.text.matchAll(TIME)) {
      const start = match.index!;
      const end = start + match[0].length;
      const cell = cellAround(row.text, start, end);
      const meridiem = match[4]?.[0].toLowerCase();
      const after = row.text.slice(end);
      if (NOT_FLIGHT_TIME.test(cell)) continue;
      if (match[2] === '.' && !meridiem) continue;
      if (/^\s?(?:hrs?|hours?)\b/i.test(after) && Number(match[1]) < 20 && /non|direct|\bin\b/i.test(cell)) continue;
      let hour = Number(match[1]);
      if (meridiem && hour >= 1 && hour <= 12) hour = (hour % 12) + (meridiem === 'p' ? 12 : 0);
      const time = makeTime(hour, Number(match[3]));
      if (!time) continue;
      const offset = DAY_OFFSET.exec(after);
      const dayOffset = offset ? (offset[2] || offset[1].toLowerCase() === 'l' ? 1 : Number(offset[1])) : null;
      found.push(locate(rows, index, start, start + match[0].trimEnd().length, { time, dayOffset, unclear: !meridiem && hour >= 1 && hour <= 12 }));
      if (meridiem) usesMeridiem = true;
    }
  });
  if (!usesMeridiem) found.forEach((item) => { item.value.unclear = false; });
  return found.sort(readingOrder);
}

/** Text between the column breaks on either side of a match. */
export function cellAround(text: string, start: number, end: number): string {
  const before = text.lastIndexOf('   ', Math.max(0, start - 1));
  const after = text.indexOf('   ', end);
  return text.slice(before === -1 ? 0 : before + 3, after === -1 ? text.length : after);
}

export interface PlaceValue {
  code: string;
  city: string;
  /** False when only a city name was readable. */
  fromCode: boolean;
  known: boolean;
}

/** Codes that are also everyday words in capital letters. They need a second clue. */
const WORDLIKE_CODES = new Set([
  'ADD', 'AUS', 'BUS', 'CAN', 'DAR', 'DEL', 'DEN', 'GOT', 'HAM', 'HER', 'KIN', 'LAS', 'LED', 'LIN', 'MAN', 'MED',
  'MEM', 'NAN', 'NAG', 'PAT', 'PEN', 'PER', 'ROB', 'SAN', 'SAT', 'SEA', 'SIN', 'SUB', 'TAS', 'TIP', 'TRD', 'AMD',
]);
const NOT_A_CODE = new Set([
  'ADT', 'CHD', 'CNN', 'INF', 'PAX', 'BDT', 'USD', 'VAT', 'TAX', 'PNR', 'ETA', 'ETD', 'GMT', 'UTC', 'SUN', 'MON', 'TUE',
  'WED', 'THU', 'FRI', 'NEW', 'FOR', 'AND', 'THE', 'ALL', 'YES', 'KGS', 'PCS', 'AIR', 'HRS', 'MIN', 'NON', 'VIA', 'PDF',
  ...MONTH_CODES,
]);
/** Place names that are also ordinary words on a booking page. */
const WORDLIKE_NAMES = new Set(['male', 'nice', 'split', 'sola', 'bari']);

export function findPlaces(rows: OcrRow[]): Mention<PlaceValue>[] {
  const codes: Mention<PlaceValue>[] = [];
  const names: Mention<PlaceValue>[] = [];

  rows.forEach((row, index) => {
    for (const match of row.text.matchAll(/(\(|\[)?\b([A-Z]{3})\b(\)|\])?/g)) {
      const code = match[2];
      const start = match.index! + (match[1] ? 1 : 0);
      const airport = findAirport(code);
      const bracketed = Boolean(match[1] && match[3]);
      if (NOT_A_CODE.has(code) || (!airport && !bracketed)) continue;
      if (airport && !bracketed && WORDLIKE_CODES.has(code) && !hasSecondClue(row.text, start, airport.city)) continue;
      codes.push(locate(rows, index, start, start + 3, {
        code, city: airport?.city ?? '', fromCode: true, known: Boolean(airport),
      }));
    }

    const tokens = [...row.text.matchAll(/[A-Za-zÀ-ɏ'’]+/g)];
    for (let at = 0; at < tokens.length; at += 1) {
      for (let size = Math.min(6, tokens.length - at); size > 0; size -= 1) {
        const last = tokens[at + size - 1];
        const start = tokens[at].index!;
        const end = last.index! + last[0].length;
        const phrase = row.text.slice(start, end);
        const folded = fold(phrase);
        if (folded.length < 4 || phrase.includes('   ') || WORDLIKE_NAMES.has(folded)) continue;
        const airport = findAirportByName(folded);
        if (!airport) continue;
        names.push(locate(rows, index, start, end, { code: airport.code, city: airport.city, fromCode: false, known: true }));
        at += size - 1;
        break;
      }
    }
  });

  const unit = typicalHeight(rows);
  // "Bangkok (DMK)" is one place. The printed code decides which airport it is.
  const alone = names.filter((name) => !codes.some((code) => {
    const sameRow = name.row === code.row && gap(name, code) < unit * 3;
    const stacked = Math.abs(name.row - code.row) <= 2 && gap(name, code) === 0
      && Math.abs(name.y0 - code.y0) < unit * 5 && name.value.code === code.value.code;
    return sameRow || stacked;
  }));
  const distinct = alone.filter((name, index) => !alone.some((other, at) =>
    at < index && other.value.code === name.value.code && other.row === name.row && gap(other, name) < unit * 4));
  return [...codes, ...distinct].sort(readingOrder);
}

const gap = (a: Mention<unknown>, b: Mention<unknown>) => Math.max(0, Math.max(a.x0, b.x0) - Math.min(a.x1, b.x1));

export function typicalHeight(rows: OcrRow[]): number {
  const heights = rows.flatMap((row) => row.words.map((word) => word.y1 - word.y0)).sort((a, b) => a - b);
  return heights[Math.floor(heights.length / 2)] || 1;
}

function hasSecondClue(text: string, start: number, city: string): boolean {
  const cell = cellAround(text, start, start + 3).trim();
  if (/^[^A-Za-z]*[A-Z]{3}[^A-Za-z]*$/.test(cell)) return true;
  if (fold(text).includes(fold(city))) return true;
  const separator = '\\s*(?:-|\\u2013|\\u2014|\\u2192|>|/|to|\\s)\\s*';
  const before = new RegExp(`\\b([A-Z]{3})${separator}$`).exec(text.slice(0, start));
  const after = new RegExp(`^${separator}([A-Z]{3})\\b`).exec(text.slice(start + 3));
  return [before?.[1], after?.[1]].some((code) => code !== undefined && findAirport(code) !== undefined && !NOT_A_CODE.has(code));
}

export interface FlightNumberValue {
  code: string;
  /** Digits as printed, leading zeros included. */
  number: string;
}

export function findFlightNumbers(rows: OcrRow[]): Mention<FlightNumberValue>[] {
  const found: Mention<FlightNumberValue>[] = [];
  rows.forEach((row, index) => {
    for (const match of row.text.matchAll(/(?<![A-Za-z0-9])([A-Z][A-Z0-9]|\d[A-Z])\s?-?\s?(\d{2,4})(?![A-Za-z0-9:.,]|\s?(?:kg|pc|am|pm)\b)/gi)) {
      const code = match[1].toUpperCase();
      if (code !== match[1]) continue;
      if (!findAirlineByCode(code)) continue;
      // A320, B738 and similar are aircraft, "10:45 AM 12" is a time.
      if (/^(?:A3\d\d|B7\d\d)$/.test(match[0].replace(/\s/g, '')) || /^AM/.test(match[0])) continue;
      found.push(locate(rows, index, match.index!, match.index! + match[0].length, { code, number: match[2] }));
    }
  });
  return found.sort(readingOrder);
}