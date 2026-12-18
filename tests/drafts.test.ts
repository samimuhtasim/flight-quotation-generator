import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createSampleQuotation } from '../src/data/sampleQuotation';
import { fileName } from '../src/lib/browser';
import { createBreakdown, createFare, createQuotation } from '../src/lib/quotationFactory';
import { formatQuotation } from '../src/lib/quotationFormatter';
import { findFormattingViolations } from '../src/lib/textRules';
import { validateQuotation } from '../src/lib/validationEngine';
import { applyReview, flightsMatch, listCorrections } from '../src/ocr/applyReview';
import { buildReview } from '../src/ocr/itineraryParser';
import { mergeReview } from '../src/ocr/mergeReview';
import { findBlockers, removeReviewSegment, setScalar, setSegmentField, updateCondition, weekdayProblem, withYear } from '../src/ocr/reviewModel';
import { pageFromText } from '../src/ocr/textLayout';
import { LocalDraftRepository, StorageFullError } from '../src/state/draftRepository';
import { draftToText, readDraftText, type Draft } from '../src/state/draftSchema';
import type { OcrRecord } from '../src/types/ocr';

const TODAY = '2026-11-01';
const OUT = 'Departure Flight\nMH 197   Malaysia Airlines\n22:55        04:55 +1\nDAC          KUL\nSun, 20 Dec 2026';
const BACK = 'Return Flight\nMH 196   Malaysia Airlines\n19:50        21:55\nKUL          DAC\nSun, 17 Jan 2027';
const read = (...texts: string[]) => buildReview(texts.map((text, index) => pageFromText(text, `page-${index + 1}`, null)), TODAY);

function makeDraft(values: Partial<Draft> = {}): Draft {
  return {
    id: 'draft_1', name: 'Family trip', createdAt: '2026-11-01T08:00:00.000Z', updatedAt: '2026-11-01T09:00:00.000Z',
    quotation: createSampleQuotation(new Date(2026, 10, 1)), ocr: null, corrections: [], ...values,
  };
}

class MemoryStorage implements Storage {
  private items = new Map<string, string>();
  constructor(private readonly limit = Infinity) {}
  get length() { return this.items.size; }
  clear() { this.items.clear(); }
  getItem(key: string) { return this.items.get(key) ?? null; }
  key(index: number) { return [...this.items.keys()][index] ?? null; }
  removeItem(key: string) { this.items.delete(key); }
  setItem(key: string, value: string) {
    if (value.length > this.limit) throw new DOMException('full', 'QuotaExceededError');
    this.items.set(key, value);
  }
}

describe('draft files', () => {
  it('comes back from JSON exactly as it was saved', () => {
    const model = read(OUT, BACK);
    const quotation = applyReview(createQuotation(), model, { flights: 'replace', keep: new Set() });
    const ocr: OcrRecord = {
      scannedAt: TODAY, images: [{ id: 'page-1', name: 'a.png', category: 'departure', confidence: 90, text: OUT }], review: model, populated: quotation,
    };
    const corrected = { ...quotation, passengers: { ...quotation.passengers, adults: 3 } };
    const draft = makeDraft({ quotation: corrected, ocr, corrections: listCorrections(quotation, corrected) });
    expect(draft.corrections).toEqual([{ label: 'Adults', scanned: 'empty', corrected: '3' }]);
    expect(readDraftText(draftToText(draft))).toEqual({ ok: true, draft });
  });

  it('keeps a worked out fare, its margin choices and hand edited text', () => {
    const quotation = createSampleQuotation(new Date(2026, 10, 1));
    quotation.fares = [createFare(undefined, {
      breakdown: {
        ...createBreakdown(), baseFare: '21679*2', tax: '100,156', amountsAre: 'each', posChargePercent: 1,
        commission: { airline: 'MH', direction: 'inbound', percent: 6.5, source: 'gozayaan' },
      },
    })];
    quotation.baggage.departure.checked = { pieces: 2, weightKg: null, perPassenger: true, concept: 'piece' };
    quotation.customText = { text: 'Edited by hand', madeFrom: 'Made by the app' };
    const draft = makeDraft({ quotation });
    expect(readDraftText(draftToText(draft))).toEqual({ ok: true, draft });
  });

  it('opens drafts from before base fare and tax became sums, and before Non-refundable', () => {
    const file = JSON.parse(draftToText(makeDraft()));
    file.quotation.fares[0].breakdown = { baseFare: 43358, tax: 100156, discountPercent: 7, aitPercent: 0.3, markup: null, posChargePercent: null };
    file.quotation.conditions = file.quotation.conditions.map((condition: { id: string; text: string }) =>
      (condition.id === 'nonrefundable' ? { ...condition, text: 'Nonrefundable.' } : condition));
    const result = readDraftText(JSON.stringify(file));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.draft.quotation.fares[0].breakdown).toMatchObject({ baseFare: '43358', tax: '100156', amountsAre: 'total', discountPercent: 7 });
    expect(result.draft.quotation.conditions.find((condition) => condition.id === 'nonrefundable')?.text).toBe('Non-refundable.');
  });

  it('opens a file that starts with a byte order mark', () => {
    expect(readDraftText(`﻿${draftToText(makeDraft())}`).ok).toBe(true);
  });

  it('explains every problem and loads nothing from a damaged file', () => {
    const file = JSON.parse(draftToText(makeDraft()));
    file.quotation.segments[0].departureDate = '2026-02-30';
    file.quotation.passengers.adults = 'two';
    file.quotation.fares[0].regularTotal = -5;
    expect(readDraftText(JSON.stringify(file))).toEqual({
      ok: false,
      problems: [
        'quotation.segments[1].departureDate should be a date such as 2026-12-20.',
        'quotation.passengers.adults should be a whole number.',
        'quotation.fares[1].regularTotal should be a number, or empty.',
      ],
    });
    expect(readDraftText('{oops').ok).toBe(false);
    expect(readDraftText('{"format":"something else"}').ok).toBe(false);
    expect(readDraftText(JSON.stringify({ ...JSON.parse(draftToText(makeDraft())), version: 99 }))).toMatchObject({ ok: false });
  });

  it('still opens the quotation when only the scan record is damaged', () => {
    const file = { ...JSON.parse(draftToText(makeDraft())), ocr: { images: 'none' } };
    expect(readDraftText(JSON.stringify(file))).toMatchObject({ ok: true, draft: { ocr: null } });
  });

  it('makes safe file names', () => {
    expect(fileName('DAC - MAN / LHR - DAC, 2026-12-05', 'txt')).toBe('DAC-MAN-LHR-DAC-2026-12-05.txt');
    expect(fileName('???', 'json')).toBe('quotation.json');
  });
});

describe('draft storage', () => {
  it('keeps every draft separate, newest first, and ignores unrelated keys', async () => {
    const storage = new MemoryStorage();
    const drafts = new LocalDraftRepository(storage);
    storage.setItem('fqg.settings', '{}');
    storage.setItem('fqg.draft.broken', '{');
    await drafts.save(makeDraft());
    await drafts.save(makeDraft({ id: 'draft_2', name: 'Second', updatedAt: '2026-11-02T09:00:00.000Z' }));
    await drafts.save(makeDraft({ name: 'Renamed' }));
    expect((await drafts.list()).map((draft) => draft.name)).toEqual(['Second', 'Renamed']);
    await drafts.remove('draft_2');
    expect((await drafts.list()).map((draft) => draft.id)).toEqual(['draft_1']);
    expect(await drafts.get('draft_2')).toBeNull();
  });

  it('says so when the browser is out of space', async () => {
    await expect(new LocalDraftRepository(new MemoryStorage(10)).save(makeDraft())).rejects.toBeInstanceOf(StorageFullError);
  });
});

describe('adding screenshots after corrections', () => {
  const corrected = () => {
    const base = read(OUT);
    let current = setSegmentField(base, base.segments[0].id, 'departureTime', '23:10');
    current = setScalar(current, 'adults', 3);
    return { base, current };
  };

  it('keeps corrections and adds the new flight', () => {
    const { base, current } = corrected();
    const merged = mergeReview(base, current, read(OUT, BACK));
    expect(merged.segments.map(({ fields }) => [fields.originCode.value, fields.departureTime.value])).toEqual([['DAC', '23:10'], ['KUL', '19:50']]);
    expect(merged.scalars.adults).toMatchObject({ value: 3, confidence: 'high' });
  });

  it('warns instead of overwriting when a new screenshot disagrees with a correction', () => {
    const { base, current } = corrected();
    const merged = mergeReview(base, current, read(OUT, 'Passengers\n2 Adults'));
    expect(merged.scalars.adults).toMatchObject({ value: 3, confidence: 'review', suggestion: { value: 2, label: 'Use 2' } });
  });

  it('does not bring back a flight or a condition the user removed', () => {
    const base = read(OUT, BACK, 'Non-refundable.');
    const trimmed = updateCondition(removeReviewSegment(base, base.segments[1].id), base.conditions[0].id, { include: false });
    const merged = mergeReview(base, trimmed, read(OUT, BACK, 'Non-refundable.', '2 Adults'));
    expect(merged.segments).toHaveLength(1);
    expect(merged.conditions[0].include).toBe(false);
  });

  it('keeps the travel year the user chose', () => {
    const yearless = OUT.replace(' 2026', '');
    const base = read(yearless);
    const merged = mergeReview(base, withYear(base, 2026), read(yearless, '2 Adults'));
    expect(merged.needsYear).toBe(false);
    expect(merged.segments[0].fields.arrivalDate.value).toBe('2026-12-21');
  });
});

describe('checks on a scan', () => {
  it('stops a date that does not match the weekday shown until someone confirms it', () => {
    const model = read(OUT.replace('Sun, 20 Dec', 'Mon, 20 Dec'));
    expect(weekdayProblem(model.segments[0])).toContain('Monday');
    expect(findBlockers(model)).toEqual(['Check 1 date that does not match the weekday shown.']);
    expect(findBlockers(setSegmentField(model, model.segments[0].id, 'departureDate', '2026-12-20'))).toEqual([]);
  });

  it('notices when the form already holds the scanned flights', () => {
    const model = read(OUT, BACK);
    const form = applyReview(createQuotation(), model, { flights: 'replace', keep: new Set() });
    expect(flightsMatch(form, model)).toBe(true);
    expect(flightsMatch(createQuotation(), model)).toBe(false);
  });
});

describe('sample quotation', () => {
  it('is complete, valid and follows the format', () => {
    const quotation = createSampleQuotation(new Date(2026, 10, 1));
    const output = formatQuotation(quotation, 'markdown');
    expect(validateQuotation(quotation, output, TODAY)).toEqual([]);
    expect(findFormattingViolations(output)).toEqual([]);
  });

  it('matches the sample draft file that ships with the app', () => {
    const result = readDraftText(readFileSync('public/samples/sample-draft.json', 'utf8'));
    expect(result.ok && formatQuotation(result.draft.quotation, 'markdown')).toBe(readFileSync('public/samples/sample-quotation.txt', 'utf8').replace(/\r\n/g, '\n').trimEnd());
  });
});
