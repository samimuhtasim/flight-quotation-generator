/**
 * Turns the rows of the airline commission sheet into a commission list.
 *
 * Columns are found by their headings, so the order may change. A cell such as "7%"
 * is 7, "0%" is 0, "-" means not offered, and words beside a number, such as
 * "7% (Except infant)", are kept as a note. Only type imports here, so Node can
 * load this file directly for the locking script.
 */
import type { CommissionList, CommissionRow, Rate } from './commission';
import type { CommissionDirection } from '../types/quotation';

const DIRECTIONS: [CommissionDirection, string][] = [['inbound', 'inbound'], ['outbound', 'outbound'], ['soto', 'soto']];

const squeeze = (text: string) => text.toLowerCase().replace(/[^a-z]+/g, ' ').trim();

export function readRate(cell: string | number | null | undefined): Rate {
  if (typeof cell === 'number') return { percent: cell > 0 && cell <= 1 ? Math.round(cell * 10000) / 100 : cell, note: '' };
  const text = String(cell ?? '').trim();
  if (text === '' || /^[-–—]+$/.test(text)) return { percent: null, note: '' };
  const number = /(\d+(?:\.\d+)?)\s*%?/.exec(text);
  if (!number) return { percent: null, note: text };
  const note = text.replace(number[0], '').replace(/^[\s(]+|[\s)]+$/g, '').trim();
  return { percent: Number(number[1]), note };
}

/** `cells` is the sheet as rows of cell values, top to bottom. */
export function readCommissionSheet(cells: (string | number | null)[][]): CommissionList {
  const headingRow = cells.findIndex((row) => row.some((cell) => squeeze(String(cell ?? '')) === 'airline'));
  if (headingRow === -1) throw new Error('No "Airline" column heading was found in the sheet.');
  const headings = cells[headingRow].map((cell) => squeeze(String(cell ?? '')));
  const column = (...words: string[]) => headings.findIndex((heading) => words.every((word) => heading.includes(word)));
  const at = { airline: column('airline'), status: column('status'), type: column('flight', 'type') };
  if (at.airline === -1) throw new Error('No "Airline" column was found.');
  const rates = (kind: 'commission' | 'markup') => Object.fromEntries(DIRECTIONS.map(([direction, word]) => [direction, column(kind, word)])) as
    Record<CommissionDirection, number>;
  const commissionColumns = rates('commission');
  const markupColumns = rates('markup');
  for (const [direction] of DIRECTIONS) {
    if (commissionColumns[direction] === -1) throw new Error(`No "Commission - ${direction}" column was found.`);
  }

  const rows: CommissionRow[] = [];
  for (const row of cells.slice(headingRow + 1)) {
    const airline = String(row[at.airline] ?? '').trim().toUpperCase();
    if (!/^[A-Z0-9]{2}$/.test(airline)) continue;
    const pick = (columns: Record<CommissionDirection, number>) => Object.fromEntries(DIRECTIONS.map(([direction]) => [
      direction, columns[direction] === -1 ? { percent: 0, note: '' } : readRate(row[columns[direction]]),
    ])) as Record<CommissionDirection, Rate>;
    rows.push({
      airline,
      active: at.status === -1 || !/deactiv|inactiv/i.test(String(row[at.status] ?? '')),
      flightType: at.type === -1 ? '' : String(row[at.type] ?? '').trim(),
      commission: pick(commissionColumns),
      markup: pick(markupColumns),
    });
  }
  if (rows.length === 0) throw new Error('No airline rows were found under the headings.');
  const title = cells.slice(0, headingRow).map((row) => row.filter(Boolean).join(' ')).find(Boolean) ?? '';
  return { source: title, rows };
}
