import type { ConditionId, Direction, JourneyStart, Quotation, TripType } from './quotation';

export const IMAGE_CATEGORIES = ['flights', 'departure', 'return', 'baggage', 'fare', 'passenger', 'other'] as const;
export type ImageCategory = (typeof IMAGE_CATEGORIES)[number];

/** `flights` holds flights in any direction, worked out per flight. */
export const CATEGORY_LABELS: Record<ImageCategory, string> = {
  flights: 'Flights, any direction',
  departure: 'Departure flights only',
  return: 'Return flights only',
  baggage: 'Baggage',
  fare: 'Fare',
  passenger: 'Passengers',
  other: 'Other',
};

export interface OcrWord {
  text: string;
  /** 0 to 100, as reported by Tesseract. */
  confidence: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Words that share a baseline, left to right. */
export interface OcrRow {
  text: string;
  words: OcrWord[];
  confidence: number;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** One recognised screenshot. `category` null means "work it out from the text". */
export interface OcrPage {
  imageId: string;
  imageName: string;
  category: ImageCategory | null;
  rows: OcrRow[];
  confidence: number;
}

export type Confidence = 'high' | 'review' | 'missing';

export interface FieldSource {
  imageId: string;
  imageName: string;
  text: string;
}

export interface Candidate<T> {
  value: T;
  source: FieldSource;
}

export interface ReviewField<T = string | number | boolean> {
  value: T | null;
  confidence: Confidence;
  note?: string;
  source?: FieldSource;
  /** Screenshots disagree. Confirming is blocked until one value is chosen. */
  conflict?: Candidate<T>[];
  /** A value the user can accept with one click. Never applied on its own. */
  suggestion?: { value: T; label: string };
  edited?: boolean;
  /** The date as read, kept so a different travel year can be applied again. */
  partial?: string;
}

export const SEGMENT_FIELDS = [
  'airline', 'flightNumber',
  'originCode', 'originCity', 'departureDate', 'departureTime', 'departureTerminal',
  'destinationCode', 'destinationCity', 'arrivalDate', 'arrivalTime', 'arrivalTerminal',
] as const;
export type SegmentFieldKey = (typeof SEGMENT_FIELDS)[number];

/**
 * Dates read without a year are held as `--MM-DD` until the user confirms the
 * travel year.
 */
export interface ReviewSegment {
  id: string;
  direction: Direction;
  directionConfidence: Confidence;
  fields: Record<SegmentFieldKey, ReviewField<string>>;
  /** Days between departure and arrival, when read from a marker such as +1. */
  arrivalOffset: number | null;
  /** Weekday printed beside the departure date, 0 for Sunday. Checked against the calendar. */
  weekday: number | null;
  source: FieldSource;
  /** Multi city trips only: set when the user says where this flight belongs. */
  journeyStart?: JourneyStart;
}

export const SCALAR_KEYS = [
  'cabinClass', 'adults', 'children', 'infants',
  'departureCabinPieces', 'departureCabinWeight', 'departureCheckedPieces', 'departureCheckedWeight',
  'returnCabinPieces', 'returnCabinWeight', 'returnCheckedPieces', 'returnCheckedWeight',
  'baggagePerPassenger',
  'currency', 'regularTotal', 'discountedTotal', 'regularPerPassenger', 'discountedPerPassenger',
] as const;
export type ScalarKey = (typeof SCALAR_KEYS)[number];

export interface ReviewCondition {
  id: string;
  conditionId: ConditionId | 'custom';
  text: string;
  include: boolean;
  confidence: Confidence;
  source: FieldSource;
}

export interface ReviewModel {
  segments: ReviewSegment[];
  tripType: ReviewField<TripType>;
  /** Airline named on a screenshot without being tied to one flight. */
  pageAirline: string;
  scalars: Record<ScalarKey, ReviewField>;
  conditions: ReviewCondition[];
  /** True while any date still lacks a year. */
  needsYear: boolean;
  /** Travel year of the first flight. Set from the weekdays or the calendar, and open to change. */
  year: number | null;
  /** Year whose weekdays match the screenshot, when there is one. */
  yearHint: number | null;
  /** Reasons the flight order needs a human look. */
  sequenceNotes: string[];
  orderConfirmed: boolean;
  notes: string[];
  categories: Record<string, { category: ImageCategory; automatic: boolean }>;
}

/** What a draft keeps about its screenshots. Image files are not stored. */
export interface OcrRecord {
  scannedAt: string;
  images: {
    id: string;
    name: string;
    category: ImageCategory;
    confidence: number;
    text: string;
  }[];
  review: ReviewModel;
  /** The form right after the scan was confirmed. Later differences are manual corrections. */
  populated: Quotation;
}