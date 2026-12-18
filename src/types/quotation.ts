/**
 * The one data model behind every quotation.
 *
 * Manual entry, OCR, drafts and JSON import all read and write this shape, and
 * the quotation formatter only ever receives this shape.
 */

export const TRIP_TYPES = ['one-way', 'round-trip', 'multi-city', 'open-jaw'] as const;
export type TripType = (typeof TRIP_TYPES)[number];

export const CABIN_CLASSES = ['Economy', 'Premium Economy', 'Business', 'First'] as const;
export type CabinClass = (typeof CABIN_CLASSES)[number];

export type Direction = 'departure' | 'return';

/** Local calendar date, `YYYY-MM-DD`, or an empty string. Never a JS Date. */
export type LocalDate = string;
/** Local wall clock time, 24 hour `HH:mm`, or an empty string. */
export type LocalTime = string;

/**
 * Multi city trips only: whether this flight begins a new journey.
 * `auto` treats a gap of 24 hours or more, or a change of airport, as a new journey.
 */
export type JourneyStart = 'auto' | 'new' | 'same';

export interface FlightSegment {
  id: string;
  direction: Direction;
  airline: string;
  flightNumber: string;
  originCity: string;
  originCode: string;
  destinationCity: string;
  destinationCode: string;
  departureDate: LocalDate;
  departureTime: LocalTime;
  arrivalDate: LocalDate;
  arrivalTime: LocalTime;
  departureTerminal: string;
  arrivalTerminal: string;
  journeyStart: JourneyStart;
}

export interface ExtraPassengerGroup {
  id: string;
  label: string;
  count: number;
}

export interface PassengerInfo {
  adults: number;
  children: number;
  infants: number;
  extraGroups: ExtraPassengerGroup[];
  /** Replaces the generated passenger description when filled. */
  descriptionOverride: string;
  /** Infants are left out of per passenger fares unless this is on. */
  infantsPayFare: boolean;
  /** Replaces the automatic fare paying passenger count when set. */
  farePayingOverride: number | null;
}

export interface BaggageItem {
  weightKg: number | null;
  /** Number of pieces. With a weight as well, the weight is per piece. */
  pieces: number | null;
  perPassenger: boolean;
  /**
   * Checked baggage only. "piece": a number of pieces, 23Kg each unless a weight is given.
   * "weight": a total weight. Missing on older drafts, where pieces decide.
   */
  concept?: 'piece' | 'weight';
}

export interface BaggageAllowance {
  cabin: BaggageItem;
  checked: BaggageItem;
}

export interface BaggageConfig {
  sameBothWays: boolean;
  departure: BaggageAllowance;
  return: BaggageAllowance;
}

/** Which commission column of the airline list applies. */
export type CommissionDirection = 'outbound' | 'inbound' | 'soto';
/** Where the base fare was taken from. GoZayaan website and Pro fares already carry the markup. */
export type FareSource = 'gds' | 'gozayaan';

/** Settings for the margin box. Null means "work it out" from the flights and the commission list. */
export interface CommissionChoice {
  airline: string | null;
  direction: CommissionDirection | null;
  percent: number | null;
  source: FareSource | null;
}

/**
 * Pricing from base fare and tax. Both are kept as typed, a number or a sum such as
 * "21679*2+16259", so they can be checked and changed later.
 */
export interface FareBreakdown {
  baseFare: string;
  tax: string;
  /** "total": the amounts cover everyone. "each": they are for one fare paying passenger. */
  amountsAre: 'total' | 'each';
  /** Taken off the base fare only. */
  discountPercent: number | null;
  /** Card machine charge, applied to the whole price after discount. */
  posChargePercent: number | null;
  commission: CommissionChoice;
}

export interface FareOption {
  id: string;
  /** Shown above the fare, for example "Economy Class" or "Option 1". */
  label: string;
  currency: string;
  /** Worked out from `breakdown` when there is one, otherwise typed in. */
  regularTotal: number | null;
  discountedTotal: number | null;
  regularPerPassengerOverride: number | null;
  discountedPerPassengerOverride: number | null;
  paymentDescription: string;
  /** One condition per line, printed directly under this fare. */
  conditions: string;
  /** Null when the prices are typed in by hand, or came from a screenshot. */
  breakdown: FareBreakdown | null;
}

export type ConditionId =
  | 'nonrefundable'
  | 'nonchangeable'
  | 'refundable'
  | 'changeable'
  | 'fareValidity'
  | 'availability'
  | 'studentFare'
  | 'usPreclearance'
  | 'specialBaggage';

export interface ConditionState {
  id: ConditionId;
  enabled: boolean;
  text: string;
}

export interface CustomNote {
  id: string;
  text: string;
}

/** Details the standard format leaves out unless someone asks for them, and the transit lines it prints. */
export interface OutputOptions {
  showFlightNumbers: boolean;
  showTerminals: boolean;
  showYear: boolean;
  checkedBaggageFirst: boolean;
  /** "Transit in Doha for 2 hours 45 minutes" between connecting flights. On by default. */
  showTransits: boolean;
}

export interface Quotation {
  tripType: TripType;
  /** Empty means "use the airlines named on the flight segments". */
  airlines: string[];
  cabinClass: CabinClass;
  /** Empty means "build the heading from the flight segments". */
  routeHeadingOverride: string;
  segments: FlightSegment[];
  passengers: PassengerInfo;
  baggage: BaggageConfig;
  fares: FareOption[];
  conditions: ConditionState[];
  customNotes: CustomNote[];
  output: OutputOptions;
  /**
   * The final text as changed by hand, and the generated text it was changed from.
   * Copy and download use it. Null when the text has not been edited.
   */
  customText: { text: string; madeFrom: string } | null;
}

export type BoldStyle = 'markdown' | 'whatsapp' | 'none';

export interface AppSettings {
  boldStyle: BoldStyle;
  defaultCurrency: string;
  defaultPaymentDescription: string;
  availabilityNoteOn: boolean;
  availabilityNoteText: string;
  /** Discount a new fare starts with. */
  defaultDiscountPercent: number;
}

export type Severity = 'error' | 'warning';
export type FormSection = 'trip' | 'flights' | 'passengers' | 'baggage' | 'fare' | 'conditions';

export interface ValidationIssue {
  id: string;
  severity: Severity;
  section: FormSection;
  message: string;
  segmentId?: string;
}
