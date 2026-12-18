/**
 * Reads flight cards from booking sites and airline apps, where a flight is laid
 * out visually instead of on one line. Departure and arrival times are paired
 * first, then each one is matched to the nearest airport, date and flight number.
 */
import { AIRLINE_NAMES, findAirlineByCode } from '../lib/airlineLookup';
import { fold } from '../lib/airportLookup';
import type { Direction } from '../types/quotation';
import type { OcrPage, OcrRow, ReviewField } from '../types/ocr';
import { emptyFields, oddMinutes, readField, sourceOf, type RawSegment } from './rawSegment';
import { distance, locate, type Mention } from './textLayout';
import {
  findDates, findFlightNumbers, findPlaces, findTimes, typicalHeight, type DateValue, type PlaceValue, type TimeValue,
} from './tokens';

/** Past this many text heights, a match is a guess and gets flagged. */
const NEAR = 9;
const REACH = 40;

/** Rows such as "Return Flight" or "Outbound: DAC to KUL" that label what follows. */
export function directionHeading(text: string): Direction | null {
  const line = text.trim().toLowerCase().replace(/^[^a-z]+/, '');
  if (line.length > 60 || /\b\d{1,2}[:.]\d{2}\b/.test(line)) return null;
  if (/^(return(ing)?|inbound|homebound)\b/.test(line) && !/^return(ing)?\s+(policy|date only|ticket)/.test(line)) return 'return';
  if (/^(depart(ure|ing)?|outbound|onward|going)\b/.test(line) && !/\barriv/.test(line)) return 'departure';
  return null;
}

export function findAirlineNames(rows: OcrRow[]): Mention<string>[] {
  const found: Mention<string>[] = [];
  rows.forEach((row, index) => {
    if (/operated\s+by/i.test(row.text)) return;
    const tokens = [...row.text.matchAll(/[A-Za-z0-9'’-]+/g)];
    for (let at = 0; at < tokens.length; at += 1) {
      for (let size = Math.min(5, tokens.length - at); size > 0; size -= 1) {
        const start = tokens[at].index!;
        const end = tokens[at + size - 1].index! + tokens[at + size - 1][0].length;
        const phrase = fold(row.text.slice(start, end));
        if (phrase.length < 4) continue;
        const match = AIRLINE_NAMES.find(([name]) => name === phrase);
        if (!match) continue;
        found.push(locate(rows, index, start, end, match[1].name));
        at += size - 1;
        break;
      }
    }
  });
  return found;
}

type TimePair = [Mention<TimeValue>, Mention<TimeValue> | null];

/** Two times on one row belong together. Otherwise times pair up going down the page. */
function pairTimes(times: Mention<TimeValue>[]): TimePair[] {
  const byRow = new Map<number, Mention<TimeValue>[]>();
  times.forEach((time) => byRow.set(time.row, [...(byRow.get(time.row) ?? []), time]));
  const pairs: TimePair[] = [];
  let waiting: Mention<TimeValue> | null = null;
  for (const row of [...byRow.keys()].sort((a, b) => a - b)) {
    const onRow = byRow.get(row)!;
    for (let index = 0; index + 1 < onRow.length; index += 2) pairs.push([onRow[index], onRow[index + 1]]);
    if (onRow.length % 2 === 0) continue;
    const single = onRow[onRow.length - 1];
    if (waiting) {
      pairs.push([waiting, single]);
      waiting = null;
    } else waiting = single;
  }
  if (waiting) pairs.push([waiting, null]);
  return pairs.sort((a, b) => a[0].row - b[0].row || a[0].x0 - b[0].x0);
}

function nearest<T>(target: Mention<unknown>, options: Mention<T>[], unit: number): { item: Mention<T>; cost: number } | null {
  let best: { item: Mention<T>; cost: number } | null = null;
  for (const item of options) {
    const cost = distance(target, item, unit);
    if (!best || cost < best.cost) best = { item, cost };
  }
  return best;
}

const timeNote = ({ time, unclear }: TimeValue) => (unclear ? 'No AM or PM could be read beside this time. Check it.' : oddMinutes(time));

function matchPlaces(pair: TimePair, places: Mention<PlaceValue>[], unit: number) {
  const [from, to] = pair;
  let best: { origin: Mention<PlaceValue>; destination: Mention<PlaceValue>; costs: [number, number]; total: number } | null = null;
  for (const origin of places) {
    for (const destination of places) {
      if (origin === destination || origin.value.code === destination.value.code) continue;
      const a = distance(from, origin, unit);
      const b = distance(to ?? from, destination, unit);
      const backwards = origin.row > destination.row || (origin.row === destination.row && origin.x0 > destination.x0);
      // A printed code beats a city name at about the same distance.
      const soft = (origin.value.fromCode ? 0 : 0.5) + (destination.value.fromCode ? 0 : 0.5);
      const total = a + b + (backwards ? 6 : 0) + soft;
      if (!best || total < best.total) best = { origin, destination, costs: [a, b], total };
    }
  }
  return best && Math.max(...best.costs) <= REACH ? best : null;
}

export function parseCards(page: OcrPage, skipRows: Set<number>): RawSegment[] {
  // Blank out rows another parser already read, keeping row numbers stable.
  const rows = page.rows.map((row, index) => (skipRows.has(index) ? { ...row, text: '', words: [] } : row));
  const times = findTimes(rows);
  if (times.length === 0) return [];
  const places = findPlaces(rows);
  const dates = findDates(rows);
  if (places.length === 0) return [];

  const unit = typicalHeight(page.rows);
  const flightNumbers = findFlightNumbers(rows);
  const airlines = findAirlineNames(rows);
  const pairs = pairTimes(times);
  const headings = rows
    .map((row, index) => ({ row: index, direction: row.text ? directionHeading(row.text) : null }))
    .filter((heading) => heading.direction !== null);

  const departures = pairs.map((pair) => pair[0]);
  /** The time each date sits closest to. Stops a flight taking the next card's date. */
  const dateOwner = new Map(dates.map((date) => [date, nearest(date, times, unit)?.item]));
  const inOrder = flightNumbers.length === pairs.length;

  return pairs.flatMap((pair, index): RawSegment[] => {
    const [from, to] = pair;
    const match = matchPlaces(pair, places, unit);
    if (!match) return [];
    const fields = emptyFields();
    const rowText = (item: Mention<unknown>) => sourceOf(page, rows[item.row].text.trim());
    const read = <T,>(value: T, item: Mention<unknown>, cost: number, note?: string): ReviewField<T> => {
      const field = readField(value, item.confidence, rowText(item), note);
      return cost > NEAR ? { ...field, confidence: 'review', note: note ?? 'Found further away on the screenshot. Check it.' } : field;
    };

    for (const [end, place, gap, time] of [['origin', match.origin, match.costs[0], from], ['destination', match.destination, match.costs[1], to]] as const) {
      // On the same line as its time, a long airport name is not far away.
      const cost = place.row === time?.row ? 0 : gap;
      const { code, city, fromCode, known } = place.value;
      const note = !known ? `Airport code ${code} is not in the list. Add the city.`
        : !fromCode ? 'Read from the city name. Check the airport code.' : undefined;
      fields[`${end}Code`] = read(code, place, cost, note);
      if (city) fields[`${end}City`] = read(city, place, cost, known && !fromCode ? undefined : note);
    }

    fields.departureTime = read(from.value.time, from, 0, timeNote(from.value));
    if (to) fields.arrivalTime = read(to.value.time, to, 0, timeNote(to.value));

    const claimedByOthers = (date: Mention<DateValue>) => {
      const owner = dateOwner.get(date);
      return owner !== undefined && owner !== from && owner !== to && departures.includes(owner)
        && distance(date, owner, unit) < distance(date, from, unit);
    };
    const own = dates.filter((date) => dateOwner.get(date) === from);
    const usable = dates.filter((date) => !claimedByOthers(date) && dateOwner.get(date) !== to);
    const departureDate = nearest(from, own.length > 0 ? own : usable, unit) ?? nearest(from, dates, unit);
    let arrivalOffset: number | null = null;
    if (departureDate) {
      const { date, ambiguous } = departureDate.item.value;
      const note = ambiguous ? 'Day and month could be the other way round. Check it.' : undefined;
      fields.departureDate = { ...read(date, departureDate.item, departureDate.cost, note), partial: date };

      const arrivalDates = to ? dates.filter((item) => dateOwner.get(item) === to && item !== departureDate.item) : [];
      const explicit = to && nearest(to, arrivalDates, unit);
      if (to && explicit && explicit.cost <= NEAR * 1.5) {
        fields.arrivalDate = { ...read(explicit.item.value.date, explicit.item, explicit.cost, explicit.item.value.ambiguous ? note : undefined), partial: explicit.item.value.date };
      } else if (to && to.value.dayOffset !== null) {
        arrivalOffset = to.value.dayOffset;
        fields.arrivalDate = { ...read(date, to, 0), partial: date };
      } else if (to && to.value.time > from.value.time) {
        arrivalOffset = 0;
        fields.arrivalDate = { ...read(date, to, 0, 'No arrival date on the screenshot. Same day is used. Check it.'), partial: date };
      } else if (to) {
        fields.arrivalDate = {
          value: null, confidence: 'missing', source: rowText(to),
          note: 'It lands earlier on the clock than it departs, with no next day marker. Choose the arrival date.',
        };
      }
    }

    const flight = inOrder
      ? { item: flightNumbers[index], cost: distance(from, flightNumbers[index], unit) }
      : nearest(from, flightNumbers, unit);
    if (flight && flight.cost <= REACH) {
      const { code, number } = flight.item.value;
      fields.flightNumber = read(`${code} ${number}`, flight.item, inOrder ? 0 : flight.cost);
      fields.airline = read(findAirlineByCode(code)!.name, flight.item, inOrder ? 0 : flight.cost);
    } else {
      const airline = nearest(from, airlines, unit);
      if (airline && airline.cost <= REACH) fields.airline = read(airline.item.value, airline.item, airline.cost);
    }

    for (const [end, time] of [['departureTerminal', from], ['arrivalTerminal', to]] as const) {
      const terminal = time && nearest(time, findTerminals(rows), unit);
      if (terminal && terminal.cost <= NEAR && nearest(terminal.item, times, unit)?.item === time) {
        fields[end] = read(terminal.item.value, terminal.item, terminal.cost);
      }
    }

    const heading = headings.filter((entry) => entry.row <= from.row).pop();
    return [{
      id: `${page.imageId}:c${index}`,
      direction: heading?.direction ?? null,
      weekday: departureDate?.item.value.weekday ?? null,
      fields,
      arrivalOffset,
      source: sourceOf(page, [...new Set([from, match.origin, to, match.destination].filter((item) => item !== null).map((item) => rows[item.row].text.trim()))].join('\n')),
    }];
  });
}

function findTerminals(rows: OcrRow[]): Mention<string>[] {
  return rows.flatMap((row, index) => [...row.text.matchAll(/\b(?:terminal\s*-?\s*([A-Z0-9]{1,2})|T([1-9][A-Z]?))\b/gi)]
    .map((match) => locate(rows, index, match.index!, match.index! + match[0].length, (match[1] ?? match[2]).toUpperCase())));
}