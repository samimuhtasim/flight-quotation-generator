import { describe, expect, it } from 'vitest';
import { combinePasses } from '../src/ocr/combinePasses';
import { buildReview } from '../src/ocr/itineraryParser';
import { TRUSTED_WORD } from '../src/ocr/rawSegment';
import { buildRows, pageFromText } from '../src/ocr/textLayout';
import type { OcrWord } from '../src/types/ocr';

const words = (text: string, confidence = 90): OcrWord[] => pageFromText(text, 'x', null, confidence).rows.flatMap((row) => row.words);
const combined = (first: string, second: string) => combinePasses(words(first), words(second));
const text = (list: OcrWord[]) => buildRows(list).map((row) => row.text.replace(/\s+/g, ' ')).join('\n');

describe('combining two readings of one screenshot', () => {
  it('keeps a word that only one reading found', () => {
    expect(text(combined('Checked 30 Kg', 'Checked 30 Kg      35 Kg'))).toBe('Checked 30 Kg 35 Kg');
    expect(text(combined('Checked 30 Kg      35 Kg', 'Checked            35 Kg'))).toBe('Checked 30 Kg 35 Kg');
  });

  it('does not repeat text that was split differently', () => {
    const joined: OcrWord[] = [{ ...words('30 Kg')[0], text: '30Kg', x1: words('30 Kg')[1].x1 }];
    expect(text(combinePasses(words('30 Kg'), joined))).toMatch(/^30 ?Kg$/);
  });

  it('prefers the longer reading when one is cut off', () => {
    const full: OcrWord[] = [{ ...words('4:55AM+1')[0] }];
    expect(text(combinePasses(words('4:55'), full))).toBe('4:55AM+1');
  });

  it('marks a value as doubtful when the readings disagree', () => {
    const [price] = combinePasses(words('221,340', 80), words('227,340', 92));
    expect(price.text).toBe('227,340');
    expect(price.confidence).toBeLessThan(TRUSTED_WORD);
  });

  it('ignores a faint mark that only one reading saw', () => {
    expect(combinePasses(words('DAC'), [...words('DAC'), { ...words('          o')[0], confidence: 41 }])).toHaveLength(1);
  });

  it('keeps a faint word, still marked as faint', () => {
    const [, meridiem] = combinePasses(words('02:40'), [...words('02:40'), { ...words('      AM')[0], confidence: 41 }]);
    expect(meridiem).toMatchObject({ text: 'AM', confidence: 41 });
  });
});

describe('times without AM or PM', () => {
  const card = (from: string, to: string) => buildReview([pageFromText(`${from}        ${to}\nDAC          KUL\nSun, 20 Dec 2026`)], '2026-11-01').segments[0].fields;

  it('asks for a check when the other time has one', () => {
    const fields = card('09:55', '04:05 PM');
    expect(fields.departureTime).toMatchObject({ value: '09:55', confidence: 'review', note: 'No AM or PM could be read beside this time. Check it.' });
    expect(fields.arrivalTime.confidence).toBe('high');
  });

  it('accepts a 24 hour clock', () => {
    expect(card('09:55', '16:05').departureTime.confidence).toBe('high');
  });
});
