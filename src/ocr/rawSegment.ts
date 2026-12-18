import type { Direction } from '../types/quotation';
import {
  SEGMENT_FIELDS, type Confidence, type FieldSource, type OcrPage, type ReviewField, type ReviewSegment, type SegmentFieldKey,
} from '../types/ocr';

/** A flight as read from one screenshot, before flights are put in order. */
export interface RawSegment extends Omit<ReviewSegment, 'direction' | 'directionConfidence'> {
  direction: Direction | null;
}

/** Below this, Tesseract's own confidence is too low to trust a value unseen. */
export const TRUSTED_WORD = 72;

export function emptyFields(): Record<SegmentFieldKey, ReviewField<string>> {
  return Object.fromEntries(SEGMENT_FIELDS.map((key) => [key, { value: null, confidence: 'missing' }])) as
    Record<SegmentFieldKey, ReviewField<string>>;
}

export function sourceOf(page: OcrPage, text: string): FieldSource {
  return { imageId: page.imageId, imageName: page.imageName, text };
}

/** Schedules run in steps of five minutes, so 7:56 is more likely a misread 7:50. */
export function oddMinutes(time: string): string | undefined {
  return Number(time.slice(3)) % 5 === 0 ? undefined : 'Flight times nearly always end in 0 or 5. Check the minutes.';
}

export function readField<T>(value: T, wordConfidence: number, source: FieldSource, note?: string): ReviewField<T> {
  const confidence: Confidence = note || wordConfidence < TRUSTED_WORD ? 'review' : 'high';
  return { value, confidence, source, ...(note ? { note } : {}) };
}