import type { LocalTime } from '../types/quotation';

const pad = (value: number) => String(value).padStart(2, '0');

export function makeTime(hour: number, minute: number): LocalTime | null {
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return `${pad(hour)}:${pad(minute)}`;
}

/**
 * Reads the ways agents type or paste times: "10:45 PM", "1045p", "22:55",
 * "2255", "7pm", "0035". Returns null when the text is not a complete time.
 */
export function parseTimeInput(input: string): LocalTime | null {
  const text = input.trim().toLowerCase().replace(/\s+/g, ' ').replace(/\./g, (_, at: number, all: string) =>
    /\d/.test(all[at - 1] ?? '') && /\d/.test(all[at + 1] ?? '') ? ':' : '');
  const match = /^(\d{1,2}):?(\d{2})?(?::\d{2})? ?([ap])?m?(?: ?(?:hrs?|h))?$/.exec(text);
  if (!match) return null;
  const meridiem = match[3];
  let hour = Number(match[1]);
  let minute = match[2] === undefined ? 0 : Number(match[2]);
  if (match[2] === undefined && !meridiem) return null;
  // "230" arrives as hour 23, minute missing. Read three digits as H:MM.
  const digits = text.replace(/\D/g, '');
  if (!text.includes(':') && digits.length === 3) {
    hour = Number(digits[0]);
    minute = Number(digits.slice(1));
  }
  if (meridiem) {
    if (hour > 12) return hour <= 23 && meridiem === 'p' ? makeTime(hour, minute) : null;
    if (hour === 0) return null;
    hour = (hour % 12) + (meridiem === 'p' ? 12 : 0);
  }
  return makeTime(hour, minute);
}

export function isValidTime(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

/** "22:55" becomes "10:55 PM". */
export function formatTime12(value: LocalTime): string {
  if (!isValidTime(value)) return '';
  const hour = Number(value.slice(0, 2));
  return `${pad(hour % 12 || 12)}:${value.slice(3)} ${hour < 12 ? 'AM' : 'PM'}`;
}