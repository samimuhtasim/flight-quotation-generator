import type {
  AppSettings, BaggageAllowance, Direction, FareBreakdown, FareOption, FlightSegment, Quotation,
} from '../types/quotation';
import { createConditions, DEFAULT_AVAILABILITY_NOTE } from './conditions';

export const DEFAULT_SETTINGS: AppSettings = {
  boldStyle: 'markdown',
  defaultCurrency: 'BDT',
  defaultPaymentDescription: 'Cash / NPSB Bank Transfer',
  availabilityNoteOn: true,
  availabilityNoteText: DEFAULT_AVAILABILITY_NOTE,
  defaultDiscountPercent: 7,
};

export function createBreakdown(settings: AppSettings = DEFAULT_SETTINGS): FareBreakdown {
  return {
    baseFare: '',
    tax: '',
    amountsAre: 'total',
    discountPercent: settings.defaultDiscountPercent,
    posChargePercent: null,
    commission: { airline: null, direction: null, percent: null, source: null },
  };
}

export function createId(prefix: string): string {
  const random = globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  return `${prefix}_${random}`;
}

export function createSegment(direction: Direction, values: Partial<FlightSegment> = {}): FlightSegment {
  return {
    id: createId('seg'),
    direction,
    airline: '',
    flightNumber: '',
    originCity: '',
    originCode: '',
    destinationCity: '',
    destinationCode: '',
    departureDate: '',
    departureTime: '',
    arrivalDate: '',
    arrivalTime: '',
    departureTerminal: '',
    arrivalTerminal: '',
    journeyStart: 'auto',
    ...values,
  };
}

export function createAllowance(): BaggageAllowance {
  return {
    cabin: { weightKg: null, pieces: null, perPassenger: true },
    checked: { weightKg: null, pieces: null, perPassenger: true },
  };
}

export function createFare(settings: AppSettings = DEFAULT_SETTINGS, values: Partial<FareOption> = {}): FareOption {
  return {
    id: createId('fare'),
    label: '',
    currency: settings.defaultCurrency,
    regularTotal: null,
    discountedTotal: null,
    regularPerPassengerOverride: null,
    discountedPerPassengerOverride: null,
    paymentDescription: settings.defaultPaymentDescription,
    conditions: '',
    // A fare made with prices already in it has typed prices. Otherwise it starts on the calculator.
    breakdown: values.regularTotal != null || values.discountedTotal != null ? null : createBreakdown(settings),
    ...values,
  };
}

export function createQuotation(settings: AppSettings = DEFAULT_SETTINGS): Quotation {
  return {
    tripType: 'round-trip',
    airlines: [],
    cabinClass: 'Economy',
    routeHeadingOverride: '',
    segments: [createSegment('departure'), createSegment('return')],
    passengers: {
      adults: 0,
      children: 0,
      infants: 0,
      extraGroups: [],
      descriptionOverride: '',
      infantsPayFare: false,
      farePayingOverride: null,
    },
    baggage: { sameBothWays: true, departure: createAllowance(), return: createAllowance() },
    fares: [createFare(settings)],
    conditions: createConditions(settings.availabilityNoteOn, settings.availabilityNoteText),
    customNotes: [],
    output: { showFlightNumbers: false, showTerminals: false, showYear: false, checkedBaggageFirst: false, showTransits: true },
    customText: null,
  };
}

export function isSegmentBlank(segment: FlightSegment): boolean {
  return !(segment.originCity || segment.originCode || segment.destinationCity || segment.destinationCode
    || segment.departureDate || segment.departureTime || segment.arrivalDate || segment.arrivalTime
    || segment.flightNumber);
}