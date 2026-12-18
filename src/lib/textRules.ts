/** House style for generated quotations. Every line of output passes through here. */

const EMOJI = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\u{FE0F}\u{200D}\u{20E3}]/gu;

/**
 * Ways of talking about connections that typed notes must not use. The quotation
 * prints its own transit lines, always worded the same way, so "transit" itself is fine.
 */
const CONNECTION_TALK =
  /\b(lay[\s-]?overs?|stop[\s-]?overs?|connect(?:ion|ing)\s+(?:times?|durations?)|waiting\s+times?|(?:air)?(?:craft|plane)\s+changes?|changes?\s+of\s+(?:aircraft|planes?)|change\s+planes?)\b/i;

export function mentionsConnections(text: string): string | null {
  return CONNECTION_TALK.exec(text)?.[0] ?? null;
}

/** Puts one space on each side of a separator dash. Hyphenated words are left alone. */
export function spaceSeparators(text: string): string {
  return text
    .replace(/[ \t]*[‒-―][ \t]*/g, ' - ')
    .replace(/[ \t]+-[ \t]*|[ \t]*-[ \t]+/g, ' - ');
}

/** Route headings contain no hyphenated words, so every dash is a separator. */
export function normalizeRouteHeading(text: string): string {
  return cleanText(text.replace(/\s*[-‐-―→>]+\s*/g, ' - ').replace(/\s*\/\s*/g, ' / '));
}

/** House spellings: "Non-refundable" and "Non-changeable", never "Nonrefundable" or "Non changeable". */
const HOUSE_SPELLINGS: [RegExp, string][] = [
  [/\bnon[ \t]?refundable\b/gi, 'non-refundable'],
  [/\bnon[ \t]?changeable\b/gi, 'non-changeable'],
];

function houseSpelling(text: string): string {
  return HOUSE_SPELLINGS.reduce((result, [pattern, spelling]) => result.replace(pattern, (found) => (
    /^N/.test(found) ? `N${spelling.slice(1)}` : spelling
  )), text);
}

/** Applies the house style to one piece of user supplied text. */
export function cleanText(text: string): string {
  return spaceSeparators(houseSpelling(text.replace(EMOJI, '').replace(/\s*&\s*/g, ' and ')))
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

export function ensureFullStop(text: string): string {
  return /[.!?:]$/.test(text) ? text : `${text}.`;
}

/** Checks finished output. Returns a description of every broken rule. */
export function findFormattingViolations(output: string): string[] {
  const problems: string[] = [];
  if (new RegExp(EMOJI.source, 'u').test(output)) problems.push('Contains an emoji.');
  if (output.includes('&')) problems.push('Contains an ampersand.');
  if (/[‒-―]/.test(output)) problems.push('Contains a long dash.');
  if (/\S-\s|\s-\S|\s{2,}-|-\s{2,}/.test(output)) problems.push('A separator dash is not spaced evenly.');
  if (mentionsConnections(output)) problems.push(`Mentions "${mentionsConnections(output)}".`);
  if (/\b([01]?\d|2[0-3]):[0-5]\d\b(?! (AM|PM)\b)/.test(output)) problems.push('A time is missing AM or PM.');
  if (/\b(?:undefined|null|NaN)\b/.test(output)) problems.push('Contains an empty value.');
  if (/\n{3,}/.test(output)) problems.push('Contains an empty section.');
  return problems;
}