import { AIRLINES, type Airline } from '../data/airlines';
import { fold } from './airportLookup';

const byCode = new Map(AIRLINES.map((airline) => [airline.code, airline]));

export function findAirlineByCode(code: string): Airline | undefined {
  return byCode.get(code.trim().toUpperCase());
}

/** Folded name to airline, longest first so "Air India Express" wins over "Air India". */
export const AIRLINE_NAMES: [string, Airline][] = AIRLINES
  .flatMap((airline) => [airline.name, ...(airline.aliases ?? [])]
    .filter(Boolean)
    .map((name) => [fold(name), airline] as [string, Airline]))
  .sort((a, b) => b[0].length - a[0].length);

export function findAirlineByName(name: string): Airline | undefined {
  const folded = fold(name);
  return AIRLINE_NAMES.find(([key]) => key === folded)?.[1];
}

export function searchAirlines(query: string, recent: string[] = [], limit = 8): string[] {
  const text = fold(query);
  const names = [...recent, ...AIRLINES.map((airline) => airline.name)];
  const unique = [...new Set(names)];
  if (!text) return unique.slice(0, limit);
  const codeMatch = findAirlineByCode(query)?.name;
  const aliasMatch = AIRLINE_NAMES.filter(([key]) => key.startsWith(text)).map(([, airline]) => airline.name);
  const starts = unique.filter((name) => fold(name).startsWith(text));
  const contains = unique.filter((name) => fold(name).includes(text));
  return [...new Set([...(codeMatch ? [codeMatch] : []), ...starts, ...aliasMatch, ...contains])].slice(0, limit);
}

/** "BS 203" to US Bangla Airlines. */
export function airlineFromFlightNumber(flightNumber: string): string {
  const match = /^([A-Z][A-Z0-9]|\d[A-Z])\s?-?\d{1,4}/i.exec(flightNumber.trim());
  return match ? findAirlineByCode(match[1])?.name ?? '' : '';
}