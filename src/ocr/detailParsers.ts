/** Reads baggage, fares, passengers and conditions from OCR rows. */
import { fold } from '../lib/airportLookup';
import { conditionDefinition } from '../lib/conditions';
import { cleanText, ensureFullStop, mentionsConnections } from '../lib/textRules';
import type { CabinClass, ConditionId, Direction } from '../types/quotation';
import type { Confidence, FieldSource, OcrPage, OcrRow, ReviewCondition } from '../types/ocr';
import { directionHeading } from './cardParser';
import { sourceOf, TRUSTED_WORD } from './rawSegment';
import { locate, type Mention } from './textLayout';
import { findPlaces, typicalHeight } from './tokens';

const blankRows = (page: OcrPage, skipRows: Set<number>): OcrRow[] =>
  page.rows.map((row, index) => (skipRows.has(index) ? { ...row, text: '', words: [] } : row));

/* ---------------------------------------------------------------- baggage */

export interface BaggageFinding {
  kind: 'cabin' | 'checked';
  weightKg: number | null;
  pieces: number | null;
  perPassenger: boolean;
  direction: Direction | null;
  /** Route printed with the allowance, resolved to a direction once flights are known. */
  route: [string, string] | null;
  confidence: Confidence;
  note?: string;
  source: FieldSource;
}

const CABIN = /\bcabin\b(?!\s+class)|\bcarry[\s-]?on\b|\bhand\s*(?:bag|lugg|carry)\w*/gi;
const CHECKED = /\bcheck(?:ed)?[\s-]?in\b|\bchecked\b|\bhold\s+(?:bag|lugg)\w*|\bregistered\s+bag\w*/gi;
const PLAIN_BAG = /\b(?:baggage|luggage)\b/i;
const PER_PASSENGER = /\bper\s*(?:pax|passenger|person|adult|travell?er)\b|\/\s*(?:pax|passenger|person|adult)\b|\beach\s+(?:passenger|person|adult|travell?er)\b/i;
const KG = '(?:kgs?|kilos?|kilograms?)\\b';
// OCR often drops the spaces, as in "1Pcx7Kg".
const PIECE = '(?:pcs?|pieces?|bags?)(?:\\b\\.?|(?=x\\s?\\d))';
const TIMES = '[x\\u00d7*]';
const AMOUNT = new RegExp([
  `(?<pw1>\\d{1,2})\\s*${PIECE}\\s*(?:${TIMES}|of|,|:|-|\\()?\\s*(?:up\\s+to\\s+)?(?<ww1>\\d{1,2})\\s*${KG}`,
  `(?<pw2>\\d{1,2})\\s*${TIMES}\\s*(?<ww2>\\d{1,2})\\s*${KG}`,
  `(?<ww3>\\d{1,2})\\s*${KG}\\s*${TIMES}\\s*(?<pw3>\\d{1,2})(?!\\d)`,
  `(?<ww4>\\d{1,2})\\s*${KG}\\s*[(,/]\\s*(?<pw4>\\d{1,2})\\s*${PIECE}`,
  `(?<w>\\d{1,2})\\s*${KG}`,
  `(?<p>\\d{1,2})\\s*${PIECE}`,
].map((part) => `(?:${part})`).join('|'), 'gi');

type Label = Mention<'cabin' | 'checked'>;

function findLabels(rows: OcrRow[]): Label[] {
  return rows.flatMap((row, index) => [
    ...[...row.text.matchAll(CABIN)].map((match) => locate(rows, index, match.index!, match.index! + match[0].length, 'cabin' as const)),
    ...[...row.text.matchAll(CHECKED)].map((match) => locate(rows, index, match.index!, match.index! + match[0].length, 'checked' as const)),
  ]).sort((a, b) => a.row - b.row || a.x0 - b.x0);
}

export function parseBaggage(page: OcrPage, skipRows: Set<number>): { findings: BaggageFinding[]; notIncluded: ReviewCondition[] } {
  const rows = blankRows(page, skipRows);
  const labels = findLabels(rows);
  const findings: BaggageFinding[] = [];
  const notIncluded: ReviewCondition[] = [];
  const unit = typicalHeight(page.rows);
  const places = findPlaces(rows);
  const pagePerPassenger = rows.some((row) => PER_PASSENGER.test(row.text) && /\d\s*(?:kg|pc|piece)/i.test(row.text));
  const pageMentionsBags = page.category === 'baggage' || rows.some((row) => PLAIN_BAG.test(row.text));

  let direction: Direction | null = null;
  let route: [string, string] | null = null;
  let columns: { direction: Direction; x: number }[] = [];

  rows.forEach((row, index) => {
    if (!row.text) return;
    const out = /\b(?:departure|outbound|onward)\b/i.exec(row.text);
    const back = /\b(?:return|inbound)\b/i.exec(row.text);
    if (out && back && !/\d\s*kg/i.test(row.text)) {
      const centerOf = (match: RegExpExecArray) => {
        const spot = locate(rows, index, match.index, match.index + match[0].length, null);
        return (spot.x0 + spot.x1) / 2;
      };
      columns = [{ direction: 'departure', x: centerOf(out) }, { direction: 'return', x: centerOf(back) }];
      direction = null;
      return;
    }
    const heading = directionHeading(row.text) ?? (out && !back ? 'departure' : back && !out ? 'return' : null);
    if (heading) {
      direction = heading;
      route = null;
    }
    const onRow = places.filter((place) => place.row === index);
    if (onRow.length >= 2) {
      route = [onRow[0].value.code, onRow[onRow.length - 1].value.code];
      if (!heading) direction = null;
    }

    const rowLabels = labels.filter((label) => label.row === index);
    const excluded = /\b(?:not\s+included|no\s+(?:free\s+)?(?:checked|check[\s-]?in|cabin)|excluded|not\s+allowed)\b/i.test(row.text);
    if (excluded && (rowLabels.length > 0 || PLAIN_BAG.test(row.text)) && !/\d\s*kg/i.test(row.text)) {
      const kind = rowLabels[0]?.value ?? 'checked';
      notIncluded.push({
        id: `${page.imageId}:bag${index}`,
        conditionId: 'custom',
        include: true,
        confidence: 'review',
        text: `${kind === 'cabin' ? 'Cabin' : 'Checked'} baggage is not included.`,
        source: sourceOf(page, row.text.trim()),
      });
      return;
    }

    const matches = [...row.text.matchAll(AMOUNT)];
    const infantOnly = /\binf(?:ant)?s?\b/i.test(row.text) && !/\badults?\b|\badt\b/i.test(row.text);
    if (matches.length === 0 || infantOnly) return;
    const amounts = matches.map((match) => locate(rows, index, match.index!, match.index! + match[0].length, match));
    // "7Kg cabin, 30Kg checked" puts the label after the amount. Most layouts put it before.
    const labelsFollow = rowLabels.length === amounts.length && rowLabels.length > 0 && amounts[0].x0 < rowLabels[0].x0;

    amounts.forEach((amount, order) => {
      const groups = amount.value.groups!;
      const number = (...keys: string[]) => {
        const text = keys.map((key) => groups[key]).find((value) => value !== undefined);
        return text === undefined ? null : Number(text);
      };
      const weightKg = number('ww1', 'ww2', 'ww3', 'ww4', 'w');
      const pieces = number('pw1', 'pw2', 'pw3', 'pw4', 'p');
      if ((weightKg ?? 1) < 1 || (pieces ?? 1) < 1 || (pieces ?? 1) > 9) return;

      const before = rowLabels.filter((label) => label.x0 < amount.x0).pop();
      const label = (labelsFollow ? rowLabels[order] : before ?? rowLabels[0]) ?? labelAbove(labels, amount, unit);
      let note: string | undefined;
      let kind = label?.value;
      if (!kind) {
        if (weightKg === null || !pageMentionsBags) return;
        kind = 'checked';
        note = 'The screenshot does not say cabin or checked. Checked is used. Check it.';
      }
      if (groups.ww4) note ??= 'Check whether the weight is per piece or the total.';

      let found = direction;
      const sharesLabel = rowLabels.length <= 1 && amounts.length > 1;
      if (columns.length > 0 && (sharesLabel || amounts.length === 1)) {
        const center = (amount.x0 + amount.x1) / 2;
        found = columns.reduce((best, column) => (Math.abs(column.x - center) < Math.abs(best.x - center) ? column : best)).direction;
      }
      findings.push({
        kind,
        weightKg,
        pieces,
        direction: found,
        route: found ? null : route,
        perPassenger: PER_PASSENGER.test(row.text) || pagePerPassenger,
        confidence: note || amount.confidence < TRUSTED_WORD ? 'review' : 'high',
        note,
        source: sourceOf(page, label && label.row !== index ? `${rows[label.row].text.trim()}\n${row.text.trim()}` : row.text.trim()),
      });
    });
  });
  return { findings, notIncluded };
}

/** Table headers sit above their values, so look up the same column first. */
function labelAbove(labels: Label[], amount: Mention<unknown>, unit: number): Label | undefined {
  const above = labels.filter((label) => label.row < amount.row && (amount.y0 - label.y1) / unit < 12);
  const overlap = (label: Label) => Math.min(label.x1, amount.x1) - Math.max(label.x0, amount.x0);
  const column = above.filter((label) => overlap(label) > -unit * 2);
  const pool = column.length > 0 ? column : above.filter((label) => (amount.y0 - label.y1) / unit < 4);
  return pool[pool.length - 1];
}

/* ------------------------------------------------------------------ fares */

export type FareKey = 'regularTotal' | 'discountedTotal' | 'regularPerPassenger' | 'discountedPerPassenger';

export interface FareFinding {
  key: FareKey;
  value: number;
  currency: string | null;
  confidence: Confidence;
  note?: string;
  source: FieldSource;
}

const CURRENCY_NAMES: [RegExp, string][] = [
  [/^(?:bdt|tk|taka|\u09f3)/i, 'BDT'], [/^(?:usd|us\$|\$)/i, 'USD'], [/^(?:eur|\u20ac)/i, 'EUR'], [/^(?:gbp|\u00a3)/i, 'GBP'],
  [/^(?:inr|\u20b9|rs)/i, 'INR'], [/^aed/i, 'AED'], [/^sar/i, 'SAR'], [/^qar/i, 'QAR'], [/^(?:myr|rm)/i, 'MYR'],
  [/^(?:sgd|s\$)/i, 'SGD'], [/^thb/i, 'THB'], [/^(?:aud|a\$)/i, 'AUD'], [/^(?:cad|c\$)/i, 'CAD'],
];
const SYMBOL = '(?:BDT|Tk\\.?|Taka|\\u09f3|USD|US\\$|S\\$|A\\$|C\\$|\\$|EUR|\\u20ac|GBP|\\u00a3|INR|\\u20b9|Rs\\.?|AED|SAR|QAR|MYR|RM|SGD|THB|AUD|CAD)';
const NUMBER = '\\d{1,6}(?:[,.]\\s?\\d{2,3})+(?!\\d)|\\d{3,8}(?:\\.\\d{1,2})?(?!\\d)';
const MINUS = '[-\\u2013]\\s?';
const MONEY = new RegExp([
  `(?<minus>${MINUS})?(?<![A-Za-z])(?<c1>${SYMBOL})\\s?[:.]?\\s?(?<minus2>${MINUS})?(?<n1>${NUMBER})`,
  `(?<![\\d,.])(?<n2>${NUMBER})\\s?(?<c2>BDT|Tk\\b|Taka|USD|EUR|GBP|INR|AED|SAR|MYR|SGD)`,
  `(?<![\\d,.:/A-Za-z-])(?<n3>${NUMBER})(?![\\d:/])`,
].join('|'), 'gi');

const PER_HEAD = /\bper\s*(?:pax|passenger|person|adult|travell?er|ticket)\b|\/\s*(?:pax|person|adult|passenger)\b|\beach\b/i;
const BEFORE = /before\s+(?:the\s+)?discount|\bregular\b|\bgross\b|\boriginal\b|\bactual\b|\bpublished\b|\bwas\b|without\s+discount/i;
const AFTER = /after\s+(?:the\s+)?discount|\bdiscounted\b|\bpayable\b|\bnet\b|\byou\s+pay\b|\bpay\s+now\b|\bfinal\b|\boffer\b|\bspecial\s+(?:fare|price)\b|\bcash\s+price\b|\bnpsb\b|\bnow\b/i;
const CUT = /\bdiscount\b|\bsav(?:e|ing)s?\b|\bcoupon\b|\bcash\s?back\b/i;
const NOT_TOTAL = /\bbase\b|\btax(?:es)?\b|\bfees?\b|\bcharges?\b|\bvat\b|\bait\b|\bsurcharge\b|\bcommission\b|\bpenalt(?:y|ies)\b|\brefund\w*|\bchange\b|\bpoints?\b|\bbooking\s+(?:id|ref)/i;
const PER_TYPE = /\b(?:adults?|adt|child(?:ren)?|chd|infants?|inf)\b/i;
const TOTAL = /\btotal\b|\bfare\b|\bprice\b|\bamount\b/i;

/** "138,988", "1,38,988" and a thousands dot all mean 138988. "1,250.50" keeps its decimals. */
function parseMoney(text: string): { value: number; odd: boolean } {
  const compact = text.replace(/\s/g, '');
  const decimals = /[.](\d{2})$/.exec(compact);
  const whole = (decimals ? compact.slice(0, -3) : compact).replace(/[.,]/g, '');
  const groups = compact.split(/[,.]/);
  const odd = groups.length > 1 && (groups[0].length > 3 || (!decimals && compact.includes('.')));
  return { value: Number(whole) + (decimals ? Number(decimals[1]) / 100 : 0), odd: odd && !(decimals && groups.length === 2) };
}

type AmountKind = 'before' | 'after' | 'cut' | 'skip' | 'total';

function kindOf(text: string): AmountKind | null {
  if (BEFORE.test(text)) return 'before';
  if (AFTER.test(text)) return 'after';
  if (CUT.test(text)) return 'cut';
  if (/\bgrand\s+total\b|\btotal\s+(?:fare|price|amount|payable)\b/i.test(text)) return 'total';
  if (NOT_TOTAL.test(text)) return 'skip';
  if (PER_TYPE.test(text) && !/\btotal\b/i.test(text)) return 'skip';
  return TOTAL.test(text) ? 'total' : null;
}

interface Amount {
  kind: AmountKind | null;
  perHead: boolean;
  value: number;
  currency: string | null;
  confidence: Confidence;
  note?: string;
  source: FieldSource;
}

export function parseFares(page: OcrPage, skipRows: Set<number>): FareFinding[] {
  const rows = blankRows(page, skipRows);
  const unit = typicalHeight(page.rows);
  const amounts: Amount[] = [];

  const moneyOn = rows.map((row) => [...row.text.matchAll(MONEY)].filter((match) => {
    const groups = match.groups!;
    if (groups.n1 || groups.n2) return true;
    // A bare number counts only with a fare word on its row, and never as a year or a reference.
    return kindOf(row.text) !== null && !/^(?:19|20)\d{2}$/.test(groups.n3) && groups.n3.replace(/\D/g, '').length <= 7
      && !/\b(?:pnr|phone|call|ref|id|no)\b/i.test(row.text);
  }));

  rows.forEach((row, index) => {
    moneyOn[index].forEach((match, order, all) => {
      const groups = match.groups!;
      const start = match.index!;
      const end = start + match[0].length;
      const previous = all[order - 1];
      const left = row.text.slice(previous ? previous.index! + previous[0].length : 0, start);
      const right = row.text.slice(end, all[order + 1]?.index ?? row.text.length);
      const spot = locate(rows, index, start, end, null);
      let kind = kindOf(left) ?? kindOf(right);
      let labelText = '';
      if (!kind) {
        const label = labelOver(rows, moneyOn, index, spot, unit);
        if (label) [kind, labelText] = [label.kind, label.text];
      }
      const perHead = /^\W*(?:per\b|\/|each\b)/i.test(right) || PER_HEAD.test(left) || PER_HEAD.test(labelText);
      // "BDT 138,988 (Before discount | BDT 69,494 per pax)": the second amount belongs to the first.
      if (!kind && perHead && order > 0) kind = amounts[amounts.length - 1]?.kind ?? null;
      if (groups.minus || groups.minus2) kind = 'cut';
      const { value, odd } = parseMoney(groups.n1 ?? groups.n2 ?? groups.n3);
      if (value < 10) return;
      const symbol = groups.c1 ?? groups.c2 ?? '';
      amounts.push({
        kind,
        perHead,
        value,
        currency: CURRENCY_NAMES.find(([pattern]) => pattern.test(symbol))?.[1] ?? null,
        confidence: odd || kind === null || spot.confidence < TRUSTED_WORD ? 'review' : 'high',
        note: odd ? 'The digits look unusual. Compare them with the screenshot.' : undefined,
        source: sourceOf(page, labelText ? `${labelText}\n${row.text.trim()}` : row.text.trim()),
      });
    });
  });
  return settleFares(amounts);
}

/** Finds a fare label stacked above an amount, as on most fare cards. */
function labelOver(rows: OcrRow[], moneyOn: unknown[][], index: number, spot: Mention<unknown>, unit: number) {
  for (let up = index - 1; up >= 0 && (spot.y0 - rows[up].y1) / unit < 2.5; up -= 1) {
    if (moneyOn[up].length > 0 || !rows[up].text) return null;
    const cells = [...rows[up].text.matchAll(/\S+(?: \S+)*/g)]
      .map((cell) => locate(rows, up, cell.index!, cell.index! + cell[0].length, cell[0]));
    const overlapping = cells.find((cell) => Math.min(cell.x1, spot.x1) - Math.max(cell.x0, spot.x0) > 0);
    const cell = overlapping ?? (cells.length === 1 ? cells[0] : undefined);
    const kind = cell ? kindOf(cell.value) : null;
    if (kind) return { kind, text: rows[up].text.trim() };
  }
  return null;
}

function settleFares(amounts: Amount[]): FareFinding[] {
  const findings: FareFinding[] = [];
  const put = (key: FareKey, amount: Amount, note?: string) => findings.push({
    key,
    value: amount.value,
    currency: amount.currency,
    source: amount.source,
    confidence: note ? 'review' : amount.confidence,
    note: note ?? amount.note,
  });
  const totals = amounts.filter((amount) => !amount.perHead);
  const before = totals.filter((amount) => amount.kind === 'before');
  const after = totals.filter((amount) => amount.kind === 'after');
  before.forEach((amount) => put('regularTotal', amount));
  after.forEach((amount) => put('discountedTotal', amount));

  // Printed totals first. Unlabelled amounts count only when nothing else was found.
  let open = totals.filter((amount) => amount.kind === 'total');
  if (open.length === 0 && before.length === 0 && after.length === 0) open = totals.filter((amount) => amount.kind === null);
  const known = new Set([...before, ...after].map((amount) => amount.value));
  const distinct = open
    .filter((amount, index) => !known.has(amount.value) && open.findIndex((other) => other.value === amount.value) === index)
    .sort((a, b) => b.value - a.value);
  if (distinct.length > 0) {
    const [highest] = distinct;
    if (before.length === 0 && after.length === 0) {
      if (distinct.length === 1) put('regularTotal', highest);
      else if (distinct.length === 2) {
        put('regularTotal', highest, 'Two totals were found. The higher one is used as the regular fare.');
        put('discountedTotal', distinct[1], 'Two totals were found. The lower one is used as the discounted fare.');
      } else distinct.forEach((amount) => put('regularTotal', amount));
    } else if (before.length === 0 && highest.value > after[0].value) put('regularTotal', highest);
    else if (after.length === 0 && highest.value < before[0].value) put('discountedTotal', highest);
  }
  for (const amount of amounts.filter((item) => item.perHead && item.kind !== 'cut' && item.kind !== 'skip')) {
    put(amount.kind === 'after' ? 'discountedPerPassenger' : 'regularPerPassenger', amount);
  }
  return findings;
}

/* ------------------------------------------------------------- passengers */

export interface PassengerFinding {
  key: 'adults' | 'children' | 'infants' | 'cabinClass' | 'total';
  value: number | CabinClass;
  confidence: Confidence;
  source: FieldSource;
}

const PASSENGER_PATTERNS = ([
  ['adults', 'adults?|adt'],
  ['children', 'children|child|chd|cnn|kids?'],
  ['infants', 'infants?|inf'],
  ['total', 'passengers?|travell?ers?|pax'],
] as [PassengerFinding['key'], string][]).map(([key, words]) => ({
  key,
  pattern: new RegExp(
    `(?<![\\d,.:])(\\d{1,2})\\s*(?:x\\s*)?(?:${words})\\b`
    + `|(?<!per\\s)\\b(?:${words})\\b(?:\\(s\\))?\\s*${TIMES.replace(']', ':]')}\\s*(\\d{1,2})\\b(?![\\d,.:]|\\s*(?:kg|pc|x\\s*\\d))`,
    'i',
  ),
}));

export function parsePassengers(page: OcrPage, skipRows: Set<number>): PassengerFinding[] {
  const findings: PassengerFinding[] = [];
  page.rows.forEach((row, index) => {
    if (skipRows.has(index)) return;
    const source = sourceOf(page, row.text.trim());
    const confidence = row.confidence < TRUSTED_WORD ? 'review' : 'high';
    const text = row.text.replace(/\([^)]*(?:yr|year|month|\+|age)[^)]*\)/gi, ' ');
    for (const { key, pattern } of PASSENGER_PATTERNS) {
      const match = pattern.exec(text);
      const value = match && Number(match[1] ?? match[2]);
      if (value && value <= 60) findings.push({ key, value, confidence, source });
    }
    const cabin: CabinClass | null = /premium\s+economy/i.test(row.text) ? 'Premium Economy'
      : /\bbusiness\b(?!\s+(?:days?|hours?|lounge))/i.test(row.text) ? 'Business'
        : /\bfirst\s+class\b/i.test(row.text) ? 'First'
          : /\beconomy\b/i.test(row.text) ? 'Economy' : null;
    if (cabin) findings.push({ key: 'cabinClass', value: cabin, confidence, source });
  });
  return findings;
}

/* ------------------------------------------------------------- conditions */

const CONDITION_PATTERNS: [ConditionId, RegExp][] = [
  ['nonrefundable', /\bnon[\s-]?refundable\b|\bnot\s+refundable\b|\bno\s+refunds?\b/i],
  ['refundable', /(?<!non[\s-]?)(?<!not\s)\brefundable\b|\brefunds?\s+(?:allowed|permitted|available)\b/i],
  ['nonchangeable', /\bnon[\s-]?change?able\b|\bnot\s+change?able\b|\bno\s+changes?\b|\bchanges?\s+(?:are\s+)?not\s+(?:allowed|permitted)\b|\bnon[\s-]?reissuable\b/i],
  ['changeable', /(?<!non[\s-]?)(?<!not\s)\bchange?able\b|\b(?:date\s+)?changes?\s+(?:are\s+)?(?:allowed|permitted|available)\b|(?<!non[\s-]?)\breissuable\b/i],
  ['fareValidity', /\bvalid\s+(?:until|till|through|up\s?to|for|by)\b|\bfare\s+validity\b|\bexpires?\b|\btime\s?limit\b/i],
  ['studentFare', /\bstudent\b/i],
  ['usPreclearance', /\bpre[\s-]?clearance\b/i],
  ['specialBaggage', /\b(?:baggage|bag|luggage)\b.*\b(?:restrict\w*|dimensions?|must|maximum|max|exceed\w*|subject\s+to)\b/i],
];

/** Words that narrow a condition, so the wording has to stay as printed. */
const LIMITS = /\b(?:fees?|charges?|charged|penalt\w*|cost|free|partial\w*|before|after|within|until|except|unless|only)\b/i;

export function parseConditions(page: OcrPage, skipRows: Set<number>): ReviewCondition[] {
  const found = new Map<string, ReviewCondition>();
  // One line can hold several conditions: "Non-refundable. Date change permitted for BDT 8,000."
  const sentences = page.rows.flatMap((row, index) => (skipRows.has(index) ? [] : row.text
    .split(/(?<=[a-z]{3}\.)\s+|\s*[;•|]\s*/i)
    .map((text) => ({ row, text }))));
  sentences.forEach(({ row, text }) => {
    if (mentionsConnections(text)) return;
    for (const [conditionId, pattern] of CONDITION_PATTERNS) {
      if (!pattern.test(text) || found.has(conditionId)) continue;
      const line = ensureFullStop(cleanText(text.replace(/\s{3,}/g, ', ').replace(/^[^A-Za-z0-9]+/, '')));
      const { defaultText } = conditionDefinition(conditionId);
      // Keep wording that carries a charge, a date or a limit. Plain labels use the house text.
      const specific = !defaultText || /\d/.test(line) || LIMITS.test(line) || fold(line).split(' ').length > 6;
      found.set(conditionId, {
        id: `${page.imageId}:${conditionId}`,
        conditionId,
        include: true,
        text: specific ? line : defaultText,
        confidence: specific || row.confidence < TRUSTED_WORD ? 'review' : 'high',
        source: sourceOf(page, row.text.trim()),
      });
    }
  });
  return [...found.values()];
}
