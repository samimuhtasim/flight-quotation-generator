/** Turns loose OCR words into rows, and text into rows for pasted or test input. */
import type { OcrPage, OcrRow, OcrWord } from '../types/ocr';

const height = (box: { y0: number; y1: number }) => box.y1 - box.y0;

export function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function makeRow(words: OcrWord[]): OcrRow {
  const ordered = [...words].sort((a, b) => a.x0 - b.x0);
  let text = '';
  ordered.forEach((word, index) => {
    if (index > 0) {
      const gap = word.x0 - ordered[index - 1].x1;
      // A wide gap is a column break. Three spaces keep columns apart in the text.
      text += gap > height(word) * 1.2 ? '   ' : ' ';
    }
    text += word.text;
  });
  return {
    text,
    words: ordered,
    confidence: ordered.reduce((sum, word) => sum + word.confidence, 0) / ordered.length,
    x0: Math.min(...ordered.map((word) => word.x0)),
    x1: Math.max(...ordered.map((word) => word.x1)),
    y0: Math.min(...ordered.map((word) => word.y0)),
    y1: Math.max(...ordered.map((word) => word.y1)),
  };
}

/**
 * Tesseract reads column by column. Itinerary cards need to be read across, so
 * words are regrouped by their vertical position.
 */
export function buildRows(words: OcrWord[]): OcrRow[] {
  const usable = words.filter((word) => word.text.trim() && word.x1 > word.x0 && word.y1 > word.y0);
  const typical = median(usable.map(height)) || 1;
  const rows: OcrWord[][] = [];
  const ordered = [...usable].sort((a, b) => (a.y0 + a.y1) - (b.y0 + b.y1));
  for (const word of ordered) {
    const center = (word.y0 + word.y1) / 2;
    const row = rows.find((candidate) => {
      const rowCenter = median(candidate.map((item) => (item.y0 + item.y1) / 2));
      const rowHeight = median(candidate.map(height));
      return Math.abs(center - rowCenter) < Math.max(Math.min(rowHeight, height(word)), typical * 0.6) * 0.55;
    });
    if (row) row.push(word);
    else rows.push([word]);
  }
  return rows.map(makeRow).sort((a, b) => (a.y0 + a.y1) - (b.y0 + b.y1));
}

/** Lays plain text out on a grid so it goes through the same parser as OCR words. */
export function pageFromText(
  text: string, imageId = 'text', category: OcrPage['category'] = null, confidence = 95,
): OcrPage {
  const words: OcrWord[] = [];
  text.split(/\r?\n/).forEach((line, lineIndex) => {
    for (const match of line.matchAll(/\S+/g)) {
      words.push({
        text: match[0],
        confidence,
        x0: match.index * 10,
        x1: (match.index + match[0].length) * 10 - 1,
        y0: lineIndex * 30,
        y1: lineIndex * 30 + 20,
      });
    }
  });
  return { imageId, imageName: imageId, category, rows: buildRows(words), confidence };
}

export interface Mention<T> {
  value: T;
  text: string;
  row: number;
  confidence: number;
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/** Page position of the characters `start` to `end` of a row. */
export function locate<T>(rows: OcrRow[], row: number, start: number, end: number, value: T): Mention<T> {
  const source = rows[row];
  let cursor = 0;
  const parts: { x0: number; x1: number; word: OcrWord }[] = [];
  source.words.forEach((word) => {
    const at = source.text.indexOf(word.text, cursor);
    cursor = at + word.text.length;
    const from = Math.max(start, at);
    const to = Math.min(end, cursor);
    if (from < to) {
      const unit = (word.x1 - word.x0) / word.text.length;
      parts.push({ word, x0: word.x0 + (from - at) * unit, x1: word.x0 + (to - at) * unit });
    }
  });
  const used = parts.length > 0 ? parts : source.words.map((word) => ({ word, x0: word.x0, x1: word.x1 }));
  return {
    value,
    text: source.text.slice(start, end).trim(),
    row,
    confidence: Math.min(...used.map((part) => part.word.confidence)),
    x0: Math.min(...used.map((part) => part.x0)),
    x1: Math.max(...used.map((part) => part.x1)),
    y0: Math.min(...used.map((part) => part.word.y0)),
    y1: Math.max(...used.map((part) => part.word.y1)),
  };
}

/** Reading distance between two mentions, measured in text heights. */
export function distance(a: Mention<unknown>, b: Mention<unknown>, unit: number): number {
  const dy = Math.abs((a.y0 + a.y1) / 2 - (b.y0 + b.y1) / 2) / unit;
  const dx = Math.max(0, Math.max(a.x0, b.x0) - Math.min(a.x1, b.x1)) / unit;
  return dy + dx * 0.35;
}