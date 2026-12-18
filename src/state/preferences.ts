/** Settings and recently used names, kept in this browser. */
import type { Airport } from '../data/airports';
import { findAirport } from '../lib/airportLookup';
import { DEFAULT_SETTINGS } from '../lib/quotationFactory';
import type { AppSettings, Quotation } from '../types/quotation';

const SETTINGS_KEY = 'fqg.settings';
const RECENT_KEY = 'fqg.recent';

export interface Recents {
  airlines: string[];
  airports: Airport[];
}

export const NO_RECENTS: Recents = { airlines: [], airports: [] };

function read<T>(key: string): Partial<T> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? '{}');
    return typeof value === 'object' && value !== null ? value as Partial<T> : {};
  } catch {
    return {};
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Preferences are a convenience. A full browser store must not stop the app.
  }
}

export const loadSettings = (): AppSettings => ({ ...DEFAULT_SETTINGS, ...read<AppSettings>(SETTINGS_KEY) });
export const saveSettings = (settings: AppSettings) => write(SETTINGS_KEY, settings);

export function loadRecents(): Recents {
  const saved = read<Recents>(RECENT_KEY);
  return {
    airlines: Array.isArray(saved.airlines) ? saved.airlines.filter((name) => typeof name === 'string') : [],
    airports: Array.isArray(saved.airports) ? saved.airports.filter((airport) => typeof airport?.code === 'string' && typeof airport?.city === 'string') : [],
  };
}
export const saveRecents = (recents: Recents) => write(RECENT_KEY, recents);

/** Remembers the airlines used, and airports that are not in the built in list. */
export function collectRecents(quotation: Quotation, previous: Recents): Recents {
  const airlines = [...quotation.airlines, ...quotation.segments.map((segment) => segment.airline)]
    .map((name) => name.trim()).filter(Boolean);
  const airports = quotation.segments.flatMap((segment) => [
    { code: segment.originCode, city: segment.originCity },
    { code: segment.destinationCode, city: segment.destinationCity },
  ]).filter(({ code, city }) => /^[A-Z]{3}$/.test(code) && city.trim() && !findAirport(code))
    .map(({ code, city }) => ({ code, city: city.trim(), country: '', name: 'Added by you' }));
  return {
    airlines: [...new Set([...airlines, ...previous.airlines])].slice(0, 12),
    airports: [...new Map([...previous.airports, ...airports].map((airport) => [airport.code, airport])).values()].slice(-50),
  };
}
