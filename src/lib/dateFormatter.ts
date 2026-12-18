/**
 * Calendar maths on plain strings.
 *
 * Airport times are local to each airport, so nothing in this file reads the
 * browser timezone. Day arithmetic goes through Date.UTC only as a calendar.
 */
import type { LocalDate, LocalTime } from '../types/quotation';

export const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
] as const;

const DAY_MS = 86_400_000;
const pad = (value: number, size = 2) => String(value).padStart(size, '0');

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function makeDate(year: number, month: number, day: number): LocalDate | null {
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return null;
  return `${pad(year, 4)}-${pad(month)}-${pad(day)}`;
}

export function parseDate(value: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  return makeDate(year, month, day) ? { year, month, day } : null;
}

export const isValidDate = (value: string): boolean => parseDate(value) !== null;

function dayNumber(value: LocalDate): number | null {
  const parts = parseDate(value);
  return parts ? Date.UTC(parts.year, parts.month - 1, parts.day) / DAY_MS : null;
}

export function addDays(value: LocalDate, days: number): LocalDate {
  const start = dayNumber(value);
  if (start === null) return value;
  const date = new Date((start + days) * DAY_MS);
  return makeDate(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()) ?? value;
}

/** Whole days from `from` to `to`, or null when either date is missing. */
export function daysBetween(from: LocalDate, to: LocalDate): number | null {
  const a = dayNumber(from);
  const b = dayNumber(to);
  return a === null || b === null ? null : b - a;
}

/** 0 is Sunday. */
export function weekdayOf(value: LocalDate): number | null {
  const number = dayNumber(value);
  return number === null ? null : new Date(number * DAY_MS).getUTCDay();
}

/** Minutes between two local clock readings. Only meaningful at one airport. */
export function minutesBetween(
  fromDate: LocalDate, fromTime: LocalTime, toDate: LocalDate, toTime: LocalTime,
): number | null {
  const days = daysBetween(fromDate, toDate);
  if (days === null || !fromTime || !toTime) return null;
  const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
  return days * 1440 + minutes(toTime) - minutes(fromTime);
}

export function ordinal(day: number): string {
  const teens = day % 100;
  if (teens >= 11 && teens <= 13) return `${day}th`;
  return `${day}${['th', 'st', 'nd', 'rd'][day % 10] ?? 'th'}`;
}

/** "2026-12-21" becomes "21st December", or "21st December 2026" with the year. */
export function formatQuotationDate(value: LocalDate, withYear = false): string {
  const parts = parseDate(value);
  if (!parts) return '';
  const text = `${ordinal(parts.day)} ${MONTHS[parts.month - 1]}`;
  return withYear ? `${text} ${parts.year}` : text;
}