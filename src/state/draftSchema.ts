/**
 * Checks drafts that come from a file or from storage before they reach the form.
 * Anything with the wrong shape is rejected with a reason, never half loaded.
 */
import { CONDITION_DEFINITIONS, RETIRED_DEFAULTS } from '../lib/conditions';
import { isValidDate } from '../lib/dateFormatter';
import { createId, createQuotation } from '../lib/quotationFactory';
import { isValidTime } from '../lib/timeFormatter';
import { CABIN_CLASSES, TRIP_TYPES, type BaggageItem, type Quotation } from '../types/quotation';
import type { OcrRecord } from '../types/ocr';
import type { Correction } from '../ocr/applyReview';

export const DRAFT_FORMAT = 'flight-quotation-draft';
export const DRAFT_VERSION = 1;

export interface Draft {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  quotation: Quotation;
  ocr: OcrRecord | null;
  /** Values changed by hand after a scan, kept for whoever picks the draft up next. */
  corrections: Correction[];
}

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Collects every problem instead of stopping at the first one. */
class Reader {
  problems: string[] = [];

  fail(path: string, expected: string) {
    if (this.problems.length < 8) this.problems.push(`${path} should be ${expected}.`);
  }

  text(source: Json, key: string, path: string, fallback = ''): string {
    const value = source[key];
    if (value === undefined) return fallback;
    if (typeof value !== 'string') this.fail(`${path}.${key}`, 'text');
    return typeof value === 'string' ? value : fallback;
  }

  flag(source: Json, key: string, path: string, fallback: boolean): boolean {
    const value = source[key];
    if (value === undefined) return fallback;
    if (typeof value !== 'boolean') this.fail(`${path}.${key}`, 'true or false');
    return typeof value === 'boolean' ? value : fallback;
  }

  amount(source: Json, key: string, path: string): number | null {
    const value = source[key];
    if (value === undefined || value === null) return null;
    const ok = typeof value === 'number' && Number.isFinite(value) && value >= 0;
    if (!ok) this.fail(`${path}.${key}`, 'a number, or empty');
    return ok ? value : null;
  }

  count(source: Json, key: string, path: string): number {
    const value = source[key] ?? 0;
    const ok = typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < 1000;
    if (!ok) this.fail(`${path}.${key}`, 'a whole number');
    return ok ? value : 0;
  }

  choice<T extends string>(source: Json, key: string, path: string, options: readonly T[], fallback: T): T {
    const value = source[key];
    if (value === undefined) return fallback;
    const found = options.find((option) => option === value);
    if (!found) this.fail(`${path}.${key}`, `one of ${options.join(', ')}`);
    return found ?? fallback;
  }

  object(source: Json, key: string, path: string): Json {
    const value = source[key];
    if (value === undefined) return {};
    if (!isObject(value)) this.fail(`${path}.${key}`, 'a group of fields');
    return isObject(value) ? value : {};
  }

  list(source: Json, key: string, path: string): Json[] {
    const value = source[key];
    if (value === undefined) return [];
    if (!Array.isArray(value) || !value.every(isObject)) {
      this.fail(`${path}.${key}`, 'a list');
      return [];
    }
    return value;
  }
}

function readQuotation(source: Json, read: Reader): Quotation {
  const base = createQuotation();
  const path = 'quotation';
  const when = (item: Json, key: string, at: string, valid: (value: string) => boolean, expected: string) => {
    const value = read.text(item, key, at);
    if (value && !valid(value)) read.fail(`${at}.${key}`, expected);
    return value;
  };

  const passengers = read.object(source, 'passengers', path);
  const baggage = read.object(source, 'baggage', path);
  const output = read.object(source, 'output', path);
  const bag = (group: Json, key: string, at: string): BaggageItem => {
    const item = read.object(group, key, at);
    return {
      weightKg: read.amount(item, 'weightKg', `${at}.${key}`),
      pieces: read.amount(item, 'pieces', `${at}.${key}`),
      perPassenger: read.flag(item, 'perPassenger', `${at}.${key}`, true),
      ...(item.concept === undefined ? {} : { concept: read.choice(item, 'concept', `${at}.${key}`, ['piece', 'weight'] as const, 'weight') }),
    };
  };
  const allowance = (key: 'departure' | 'return') => {
    const group = read.object(baggage, key, `${path}.baggage`);
    const at = `${path}.baggage.${key}`;
    return { cabin: bag(group, 'cabin', at), checked: bag(group, 'checked', at) };
  };
  const savedConditions = read.list(source, 'conditions', path);
  const airlines = source.airlines ?? [];
  const airlineList = Array.isArray(airlines) && airlines.every((name) => typeof name === 'string');
  if (!airlineList) read.fail(`${path}.airlines`, 'a list of names');

  return {
    tripType: read.choice(source, 'tripType', path, TRIP_TYPES, 'round-trip'),
    airlines: airlineList ? airlines : [],
    cabinClass: read.choice(source, 'cabinClass', path, CABIN_CLASSES, 'Economy'),
    routeHeadingOverride: read.text(source, 'routeHeadingOverride', path),
    segments: read.list(source, 'segments', path).map((item, index) => {
      const at = `${path}.segments[${index + 1}]`;
      const field = (key: string) => read.text(item, key, at);
      return {
        id: field('id') || createId('seg'),
        direction: read.choice(item, 'direction', at, ['departure', 'return'] as const, 'departure'),
        airline: field('airline'),
        flightNumber: field('flightNumber'),
        originCity: field('originCity'),
        originCode: field('originCode'),
        destinationCity: field('destinationCity'),
        destinationCode: field('destinationCode'),
        departureDate: when(item, 'departureDate', at, isValidDate, 'a date such as 2026-12-20'),
        departureTime: when(item, 'departureTime', at, isValidTime, 'a 24 hour time such as 22:55'),
        arrivalDate: when(item, 'arrivalDate', at, isValidDate, 'a date such as 2026-12-21'),
        arrivalTime: when(item, 'arrivalTime', at, isValidTime, 'a 24 hour time such as 04:55'),
        departureTerminal: field('departureTerminal'),
        arrivalTerminal: field('arrivalTerminal'),
        journeyStart: read.choice(item, 'journeyStart', at, ['auto', 'new', 'same'] as const, 'auto'),
      };
    }),
    passengers: {
      adults: read.count(passengers, 'adults', `${path}.passengers`),
      children: read.count(passengers, 'children', `${path}.passengers`),
      infants: read.count(passengers, 'infants', `${path}.passengers`),
      extraGroups: read.list(passengers, 'extraGroups', `${path}.passengers`).map((item, index) => ({
        id: read.text(item, 'id', `${path}.passengers.extraGroups[${index + 1}]`) || createId('pax'),
        label: read.text(item, 'label', `${path}.passengers.extraGroups[${index + 1}]`),
        count: read.count(item, 'count', `${path}.passengers.extraGroups[${index + 1}]`),
      })),
      descriptionOverride: read.text(passengers, 'descriptionOverride', `${path}.passengers`),
      infantsPayFare: read.flag(passengers, 'infantsPayFare', `${path}.passengers`, false),
      farePayingOverride: read.amount(passengers, 'farePayingOverride', `${path}.passengers`),
    },
    baggage: {
      sameBothWays: read.flag(baggage, 'sameBothWays', `${path}.baggage`, true),
      departure: allowance('departure'),
      return: allowance('return'),
    },
    fares: read.list(source, 'fares', path).map((item, index) => {
      const at = `${path}.fares[${index + 1}]`;
      return {
        id: read.text(item, 'id', at) || createId('fare'),
        label: read.text(item, 'label', at),
        currency: read.text(item, 'currency', at, 'BDT'),
        regularTotal: read.amount(item, 'regularTotal', at),
        discountedTotal: read.amount(item, 'discountedTotal', at),
        regularPerPassengerOverride: read.amount(item, 'regularPerPassengerOverride', at),
        discountedPerPassengerOverride: read.amount(item, 'discountedPerPassengerOverride', at),
        paymentDescription: read.text(item, 'paymentDescription', at),
        conditions: read.text(item, 'conditions', at),
        // Older drafts have no breakdown: their prices were typed in, so they stay that way.
        breakdown: item.breakdown === undefined || item.breakdown === null ? null : (() => {
          const saved = read.object(item, 'breakdown', at);
          const where = `${at}.breakdown`;
          // Earlier versions kept base fare and tax as numbers. Today they are kept as typed.
          const typed = (key: string) => (typeof saved[key] === 'number' ? String(saved[key]) : read.text(saved, key, where));
          const choice = read.object(saved, 'commission', where);
          // Empty means "work it out", so null is a valid value here.
          const optional = <T extends string>(key: string, options?: readonly T[]): T | null => {
            const value = choice[key];
            if (value === null || value === undefined || value === '') return null;
            if (typeof value === 'string' && (!options || options.includes(value as T))) return value as T;
            read.fail(`${where}.commission.${key}`, options ? `one of ${options.join(', ')}, or empty` : 'text, or empty');
            return null;
          };
          return {
            baseFare: typed('baseFare'),
            tax: typed('tax'),
            amountsAre: read.choice(saved, 'amountsAre', where, ['total', 'each'] as const, 'total'),
            discountPercent: read.amount(saved, 'discountPercent', where),
            posChargePercent: read.amount(saved, 'posChargePercent', where),
            commission: {
              airline: optional<string>('airline'),
              direction: optional('direction', ['outbound', 'inbound', 'soto'] as const),
              percent: read.amount(choice, 'percent', `${where}.commission`),
              source: optional('source', ['gds', 'gozayaan'] as const),
            },
          };
        })(),
      };
    }),
    conditions: CONDITION_DEFINITIONS.map(({ id, defaultText }) => {
      const saved = savedConditions.find((item) => item.id === id);
      const at = `${path}.conditions.${id}`;
      if (!saved) return { id, enabled: false, text: defaultText };
      const text = read.text(saved, 'text', at, defaultText);
      // "Nonrefundable." from an older draft becomes today's "Non-refundable.".
      return { id, enabled: read.flag(saved, 'enabled', at, false), text: text === RETIRED_DEFAULTS[id] ? defaultText : text };
    }),
    customNotes: read.list(source, 'customNotes', path).map((item, index) => ({
      id: read.text(item, 'id', `${path}.customNotes[${index + 1}]`) || createId('note'),
      text: read.text(item, 'text', `${path}.customNotes[${index + 1}]`),
    })),
    output: {
      showFlightNumbers: read.flag(output, 'showFlightNumbers', `${path}.output`, base.output.showFlightNumbers),
      showTerminals: read.flag(output, 'showTerminals', `${path}.output`, base.output.showTerminals),
      showYear: read.flag(output, 'showYear', `${path}.output`, base.output.showYear),
      checkedBaggageFirst: read.flag(output, 'checkedBaggageFirst', `${path}.output`, base.output.checkedBaggageFirst),
      showTransits: read.flag(output, 'showTransits', `${path}.output`, base.output.showTransits),
    },
    customText: source.customText === undefined || source.customText === null ? null : (() => {
      const custom = read.object(source, 'customText', path);
      return { text: read.text(custom, 'text', `${path}.customText`), madeFrom: read.text(custom, 'madeFrom', `${path}.customText`) };
    })(),
  };
}

/** Scan details are optional extras, so a damaged record is dropped and the quotation still opens. */
function readOcr(value: unknown): OcrRecord | null {
  if (!isObject(value) || !Array.isArray(value.images) || !isObject(value.review) || !isObject(value.populated)) return null;
  const review = value.review;
  const imagesOk = value.images.every((image) => isObject(image) && typeof image.id === 'string' && typeof image.name === 'string'
    && typeof image.text === 'string' && typeof image.category === 'string' && typeof image.confidence === 'number');
  if (!imagesOk || !Array.isArray(review.segments) || !isObject(review.scalars) || !Array.isArray(review.conditions)) return null;
  const read = new Reader();
  const populated = readQuotation(value.populated, read);
  if (read.problems.length > 0) return null;
  return { ...(value as unknown as OcrRecord), populated };
}

export type DraftResult = { ok: true; draft: Draft } | { ok: false; problems: string[] };

export function readDraft(value: unknown): DraftResult {
  if (!isObject(value)) return { ok: false, problems: ['This file does not contain a quotation draft.'] };
  if (value.format !== DRAFT_FORMAT) return { ok: false, problems: ['This file was not exported from the Flight Quotation Generator.'] };
  if (typeof value.version !== 'number' || value.version > DRAFT_VERSION) {
    return { ok: false, problems: ['This draft comes from a newer version of the application. Refresh the page and try again.'] };
  }
  if (!isObject(value.quotation)) return { ok: false, problems: ['The quotation details are missing from this file.'] };

  const read = new Reader();
  const now = new Date().toISOString();
  const draft: Draft = {
    id: read.text(value, 'id', 'draft') || createId('draft'),
    name: read.text(value, 'name', 'draft').trim() || 'Imported quotation',
    createdAt: read.text(value, 'createdAt', 'draft', now),
    updatedAt: read.text(value, 'updatedAt', 'draft', now),
    quotation: readQuotation(value.quotation, read),
    ocr: readOcr(value.ocr),
    corrections: read.list(value, 'corrections', 'draft').map((item) => ({
      label: read.text(item, 'label', 'corrections'),
      scanned: read.text(item, 'scanned', 'corrections'),
      corrected: read.text(item, 'corrected', 'corrections'),
    })),
  };
  return read.problems.length > 0 ? { ok: false, problems: read.problems } : { ok: true, draft };
}

export function readDraftText(text: string): DraftResult {
  try {
    return readDraft(JSON.parse(text.replace(/^﻿/, '')));
  } catch {
    return { ok: false, problems: ['This is not a quotation file saved by this app.'] };
  }
}

export const toDraftFile = (draft: Draft) => ({ format: DRAFT_FORMAT, version: DRAFT_VERSION, ...draft });
export const draftToText = (draft: Draft): string => JSON.stringify(toDraftFile(draft), null, 2);
