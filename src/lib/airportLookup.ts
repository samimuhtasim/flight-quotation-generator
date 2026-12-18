import { AIRPORTS, CITY_ALIASES, type Airport } from '../data/airports';

const byCode = new Map(AIRPORTS.map((airport) => [airport.code, airport]));

export const fold = (text: string): string =>
  text.toLowerCase().normalize('NFD').replace(/[̀-ͯ.'’]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

export function findAirport(code: string): Airport | undefined {
  return byCode.get(code.trim().toUpperCase());
}

/** Matches a city or airport name exactly, ignoring case, accents and punctuation. */
const byName = new Map<string, Airport>();
for (const airport of AIRPORTS) {
  for (const key of [airport.city, airport.name, `${airport.name} airport`]) {
    const folded = fold(key);
    if (folded && !byName.has(folded)) byName.set(folded, airport);
  }
}
for (const [alias, code] of Object.entries(CITY_ALIASES)) {
  const airport = byCode.get(code);
  if (airport && !byName.has(fold(alias))) byName.set(fold(alias), airport);
}

export function findAirportByName(name: string): Airport | undefined {
  return byName.get(fold(name));
}

/** Names long enough to look for inside a line of recognised text. */
export const SEARCHABLE_PLACE_NAMES: [string, Airport][] = [...byName.entries()]
  .filter(([name]) => name.length >= 4)
  .sort((a, b) => b[0].length - a[0].length);

export function searchAirports(query: string, extra: Airport[] = [], limit = 8): Airport[] {
  const text = fold(query);
  const pool = [...extra.filter((airport) => !byCode.has(airport.code)), ...AIRPORTS];
  if (!text) return pool.slice(0, limit);
  const alias = CITY_ALIASES[text];
  const score = (airport: Airport): number => {
    const code = airport.code.toLowerCase();
    const city = fold(airport.city);
    const name = fold(airport.name);
    if (code === text) return 0;
    if (alias === airport.code) return 1;
    if (city === text) return 1;
    if (city.startsWith(text)) return 2;
    if (code.startsWith(text)) return 3;
    if (city.split(' ').some((word) => word.startsWith(text))) return 4;
    if (name.split(' ').some((word) => word.startsWith(text))) return 5;
    if (name.includes(text) || airport.country.toLowerCase() === text) return 6;
    return Infinity;
  };
  return pool
    .map((airport, index) => ({ airport, index, rank: score(airport) }))
    .filter((entry) => entry.rank < Infinity)
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .slice(0, limit)
    .map((entry) => entry.airport);
}