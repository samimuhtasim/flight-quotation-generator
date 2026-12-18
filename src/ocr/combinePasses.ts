/**
 * Tesseract sometimes skips a word completely at one size and reads it at
 * another, so every screenshot is read twice. A word found by either pass is
 * kept. Where the passes disagree, the value is marked as doubtful.
 */
import type { OcrWord } from '../types/ocr';
import { TRUSTED_WORD } from './rawSegment';

/** A faint single mark that only one pass saw is an icon or a border. Faint words stay, and get flagged later. */
const isMark = (word: OcrWord) => word.confidence < 60 && !/[A-Za-z0-9]{2}/.test(word.text);

const overlap = (a0: number, a1: number, b0: number, b1: number) => (Math.min(a1, b1) - Math.max(a0, b0)) / Math.min(a1 - a0, b1 - b0);
const samePlace = (a: OcrWord, b: OcrWord) => overlap(a.x0, a.x1, b.x0, b.x1) > 0.3 && overlap(a.y0, a.y1, b.y0, b.y1) > 0.5;

const letters = (words: OcrWord[]) => [...words].sort((a, b) => a.x0 - b.x0).map((word) => word.text).join('').replace(/[^A-Za-z0-9]/g, '');
const width = (words: OcrWord[]) => Math.max(...words.map((word) => word.x1)) - Math.min(...words.map((word) => word.x0));
const clarity = (words: OcrWord[]) => words.reduce((sum, word) => sum + word.confidence, 0) / words.length;

function settle(first: OcrWord[], second: OcrWord[]): OcrWord[] {
  const [a, b] = [letters(first), letters(second)];
  if (a === b) return clarity(first) >= clarity(second) ? first : second;
  // "4:55" against "4:55 AM" is the same text with a piece missing, not a disagreement.
  if (b.includes(a) && width(second) > width(first) * 1.1) return second;
  if (a.includes(b) && width(first) > width(second) * 1.1) return first;
  const better = clarity(first) >= clarity(second) ? first : second;
  return better.map((word) => ({ ...word, confidence: Math.min(word.confidence, TRUSTED_WORD - 1) }));
}

/** Both lists must use the same coordinates. */
export function combinePasses(first: OcrWord[], second: OcrWord[]): OcrWord[] {
  const waiting = new Set([...first, ...second]);
  const isFirst = new Set(first);
  const result: OcrWord[] = [];
  while (waiting.size > 0) {
    // Gather everything that sits on the same spot, such as "30Kg" over "30" and "Kg".
    const group: OcrWord[] = [waiting.values().next().value!];
    waiting.delete(group[0]);
    for (const word of group) {
      for (const other of waiting) {
        if (isFirst.has(other) !== isFirst.has(word) && samePlace(word, other)) {
          group.push(other);
          waiting.delete(other);
        }
      }
    }
    const [a, b] = [group.filter((word) => isFirst.has(word)), group.filter((word) => !isFirst.has(word))];
    if (a.length > 0 && b.length > 0) result.push(...settle(a, b));
    else result.push(...group.filter((word) => !isMark(word)));
  }
  return result;
}
