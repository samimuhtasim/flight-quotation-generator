/**
 * Runs the real Tesseract engine on the sample screenshots and checks the whole
 * path: image, preparation, words, rows, parser, review, form, quotation.
 */
import { join } from 'node:path';
import { createWorker, OEM, PSM, type Worker } from 'tesseract.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createQuotation } from '../src/lib/quotationFactory';
import { formatQuotation } from '../src/lib/quotationFormatter';
import { findFormattingViolations } from '../src/lib/textRules';
import { applyReview } from '../src/ocr/applyReview';
import { buildReview } from '../src/ocr/itineraryParser';
import { combinePasses } from '../src/ocr/combinePasses';
import { flattenToGrey, passScales, pgmFile } from '../src/ocr/imageProcessing';
import { readableWords } from '../src/ocr/ocrProcessor';
import { findBlockers, withYear } from '../src/ocr/reviewModel';
import { buildRows } from '../src/ocr/textLayout';
import type { OcrPage } from '../src/types/ocr';
import { enlarge, readPng } from './png';

let worker: Worker;

beforeAll(async () => {
  worker = await createWorker('eng', OEM.LSTM_ONLY, {
    langPath: join(process.cwd(), 'node_modules/@tesseract.js-data/eng/4.0.0_best_int'), cacheMethod: 'none',
  });
  await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT, user_defined_dpi: '150' });
});
afterAll(() => worker.terminate());

/** `prepared` uses the same two passes, enlargement and clean up as the browser. */
async function scan(name: string, prepared = true): Promise<OcrPage> {
  const path = join(process.cwd(), 'public/samples', `${name}.png`);
  const original = readPng(path);
  const recognize = async (image: string | Buffer, scale: number) =>
    readableWords((await worker.recognize(image, {}, { text: true, blocks: true })).data.blocks, scale);
  const pass = (scale: number, toFirst: number) => {
    const { width, height, rgba } = enlarge(original, scale);
    return recognize(Buffer.from(pgmFile(flattenToGrey(rgba, width, height), width, height)), toFirst);
  };
  const [first, second] = passScales(original.width);
  const words = prepared ? combinePasses(await pass(first, 1), await pass(second, first / second)) : await recognize(path, 1);
  const rows = buildRows(words);
  if (process.env.SHOW_OCR) console.log(`--- ${name}\n${rows.map((row) => row.text).join('\n')}`);
  return { imageId: name, imageName: `${name}.png`, category: null, rows, confidence: 90 };
}

describe('OCR on sample screenshots', () => {
  it('turns six shuffled screenshots into one open jaw quotation', async () => {
    const pages: OcrPage[] = [];
    for (const name of ['6-fare', '4-return-second', '2-departure-second', '5-baggage', '3-return-first', '1-departure-first']) pages.push(await scan(name));
    const model = buildReview(pages, '2026-11-01');
    expect(findBlockers(model)).toEqual([]);
    expect(Object.fromEntries(Object.entries(model.categories).map(([id, { category }]) => [id, category]))).toEqual({
      '1-departure-first': 'departure', '2-departure-second': 'departure', '3-return-first': 'return', '4-return-second': 'return',
      '5-baggage': 'baggage', '6-fare': 'fare',
    });
    const quotation = applyReview(createQuotation(), model, { flights: 'replace', keep: new Set() });
    const output = formatQuotation(quotation, 'none');
    expect(findFormattingViolations(output)).toEqual([]);
    expect(output).toBe(`DAC - MAN / LHR - DAC
Emirates
2 Adults

Departure Flight
5th December departure from Dhaka at 01:00 AM - landing in Dubai at 04:25 AM
Transit in Dubai for 2 hours 45 minutes
5th December departure from Dubai at 07:10 AM - landing in Manchester at 11:15 AM

Return Flight
20th December departure from London Heathrow at 03:50 PM - landing in Dubai on 21st December at 02:40 AM
Transit in Dubai for 1 hour 50 minutes
21st December departure from Dubai at 04:30 AM - landing in Dhaka at 10:55 AM

Baggage Allowance:
Departure Flight:
* Cabin baggage: 1 Pc x 7Kg per passenger.
* Checked baggage: 30Kg per passenger.
Return Flight:
* Cabin baggage: 1 Pc x 7Kg per passenger.
* Checked baggage: 35Kg per passenger (no single piece over 30Kg).

BDT 221,340 (Before discount | BDT 110,670 per pax)
BDT 215,000 (After discount | Cash / NPSB Bank Transfer | BDT 107,500 per pax)

Please note:
* Non-refundable.
* Date change permitted with a fee of BDT 8,000.
* The price shown here is the current price and can change at any moment due to availability from the airlines.`);
  });

  it('reads a Sabre screen', async () => {
    const model = withYear(buildReview([await scan('gds-sabre')], '2026-11-01'), 2026);
    expect(model.segments.map(({ fields }) => [fields.flightNumber.value, fields.departureDate.value, fields.departureTime.value, fields.arrivalDate.value, fields.arrivalTime.value]))
      .toEqual([['MH 197', '2026-12-20', '22:55', '2026-12-21', '04:55'], ['MH 196', '2027-01-17', '19:50', '2027-01-17', '21:55']]);
    expect(model.tripType.value).toBe('round-trip');
  });

  it('flags the zeros it cannot read when an image is not cleaned up first', async () => {
    const model = withYear(buildReview([await scan('gds-sabre', false)], '2026-11-01'), 2026);
    const truth = [['2026-12-20', '22:55', '2026-12-21', '04:55'], ['2027-01-17', '19:50', '2027-01-17', '21:55']];
    model.segments.forEach(({ fields }, index) => {
      [fields.departureDate, fields.departureTime, fields.arrivalDate, fields.arrivalTime].forEach((field, at) => {
        if (field.value !== truth[index][at]) expect(field.confidence).not.toBe('high');
      });
    });
  });

  it('reads a vertical timeline without a year and works the year out', async () => {
    const model = buildReview([await scan('timeline')], '2026-11-01');
    expect(model.needsYear).toBe(false);
    expect(findBlockers(model)).toEqual([]);
    const { fields } = model.segments[0];
    expect([fields.originCode.value, fields.destinationCode.value, fields.departureTime.value, fields.arrivalTime.value, fields.arrivalDate.value])
      .toEqual(['DAC', 'KUL', '22:55', '04:55', '2026-12-21']);
  });

  it('reads a dark GDS screen with weekday names and 12 hour times', async () => {
    const model = buildReview([await scan('gds-ethiopian')], '2026-12-18');
    expect(findBlockers(model)).toEqual([]);
    expect(model.tripType.value).toBe('round-trip');
    expect(model.segments.map(({ fields, direction }) => [
      fields.flightNumber.value, fields.originCode.value, fields.destinationCode.value, fields.departureDate.value,
      fields.departureTime.value, fields.arrivalDate.value, fields.arrivalTime.value, direction,
    ])).toEqual([
      ['ET 319', 'NBO', 'ADD', '2027-01-30', '17:25', '2027-01-30', '19:25', 'departure'],
      ['ET 680', 'ADD', 'DAC', '2027-01-30', '23:50', '2027-01-31', '10:05', 'departure'],
      ['ET 681', 'DAC', 'ADD', '2027-02-09', '14:20', '2027-02-09', '19:05', 'return'],
      ['ET 308', 'ADD', 'NBO', '2027-02-09', '23:35', '2027-02-10', '01:55', 'return'],
    ]);
    const output = formatQuotation(applyReview(createQuotation(), model, { flights: 'replace', keep: new Set() }), 'none');
    expect(output).toContain(`NBO - DAC - NBO
Ethiopian Airlines

Departure Flight
30th January departure from Nairobi at 05:25 PM - landing in Addis Ababa at 07:25 PM
Transit in Addis Ababa for 4 hours 25 minutes
30th January departure from Addis Ababa at 11:50 PM - landing in Dhaka on 31st January at 10:05 AM

Return Flight
9th February departure from Dhaka at 02:20 PM - landing in Addis Ababa at 07:05 PM
Transit in Addis Ababa for 4 hours 30 minutes
9th February departure from Addis Ababa at 11:35 PM - landing in Nairobi on 10th February at 01:55 AM`);
    expect(findFormattingViolations(output)).toEqual([]);
  });
});
