import type { ConditionId, ConditionState } from '../types/quotation';

export const DEFAULT_AVAILABILITY_NOTE =
  'The price shown here is the current price and can change at any moment due to availability from the airlines.';

export interface ConditionDefinition {
  id: ConditionId;
  label: string;
  defaultText: string;
  /** Shown while the text is empty. These print only once filled in. */
  placeholder?: string;
}

export const CONDITION_DEFINITIONS: ConditionDefinition[] = [
  { id: 'nonrefundable', label: 'Non-refundable', defaultText: 'Non-refundable.' },
  { id: 'nonchangeable', label: 'Non-changeable', defaultText: 'Non-changeable.' },
  { id: 'refundable', label: 'Refundable subject to airline rules', defaultText: 'Refundable subject to airline rules.' },
  { id: 'changeable', label: 'Changeable subject to airline rules', defaultText: 'Changeable subject to airline rules.' },
  { id: 'fareValidity', label: 'Fare validity', defaultText: '', placeholder: 'Fare valid until 6:00 PM on 18th December.' },
  { id: 'studentFare', label: 'Student fare eligibility', defaultText: 'This fare is for eligible students only.' },
  { id: 'usPreclearance', label: 'US Preclearance eligibility', defaultText: 'This itinerary is eligible for US Preclearance.' },
  { id: 'specialBaggage', label: 'Special baggage restrictions', defaultText: '', placeholder: 'Cabin bag must not exceed 55 x 40 x 20 cm.' },
  { id: 'availability', label: 'Current price subject to availability', defaultText: DEFAULT_AVAILABILITY_NOTE },
];

/** Default wording older versions used, so saved drafts can be brought up to date. */
export const RETIRED_DEFAULTS: Partial<Record<ConditionId, string>> = {
  nonrefundable: 'Nonrefundable.',
  nonchangeable: 'Non changeable.',
};

export const conditionDefinition = (id: ConditionId): ConditionDefinition =>
  CONDITION_DEFINITIONS.find((definition) => definition.id === id)!;

export function createConditions(availabilityOn: boolean, availabilityText: string): ConditionState[] {
  return CONDITION_DEFINITIONS.map(({ id, defaultText }) => ({
    id,
    enabled: id === 'availability' && availabilityOn,
    text: id === 'availability' ? availabilityText : defaultText,
  }));
}