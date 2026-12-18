import { addDays, makeDate } from '../lib/dateFormatter';
import { createQuotation, createSegment } from '../lib/quotationFactory';
import type { Quotation } from '../types/quotation';

/**
 * A family trip that uses most of the form. Flight times and prices are made up.
 * Dates start three weeks after `today` so the sample never looks out of date.
 */
export function createSampleQuotation(today: Date): Quotation {
  const start = addDays(makeDate(today.getFullYear(), today.getMonth() + 1, today.getDate())!, 21);
  const day = (offset: number) => addDays(start, offset);
  const base = createQuotation();
  return {
    ...base,
    tripType: 'round-trip',
    airlines: ['Malaysia Airlines'],
    segments: [
      createSegment('departure', {
        airline: 'Malaysia Airlines', flightNumber: 'MH 197',
        originCity: 'Dhaka', originCode: 'DAC', destinationCity: 'Kuala Lumpur', destinationCode: 'KUL',
        departureDate: day(0), departureTime: '22:55', arrivalDate: day(1), arrivalTime: '04:55',
      }),
      createSegment('departure', {
        airline: 'Malaysia Airlines', flightNumber: 'MH 141',
        originCity: 'Kuala Lumpur', originCode: 'KUL', destinationCity: 'Sydney', destinationCode: 'SYD',
        departureDate: day(1), departureTime: '09:30', arrivalDate: day(1), arrivalTime: '20:40',
      }),
      createSegment('return', {
        airline: 'Malaysia Airlines', flightNumber: 'MH 122',
        originCity: 'Sydney', originCode: 'SYD', destinationCity: 'Kuala Lumpur', destinationCode: 'KUL',
        departureDate: day(16), departureTime: '13:20', arrivalDate: day(16), arrivalTime: '18:55',
      }),
      createSegment('return', {
        airline: 'Malaysia Airlines', flightNumber: 'MH 196',
        originCity: 'Kuala Lumpur', originCode: 'KUL', destinationCity: 'Dhaka', destinationCode: 'DAC',
        departureDate: day(16), departureTime: '19:50', arrivalDate: day(16), arrivalTime: '21:55',
      }),
    ],
    passengers: { ...base.passengers, adults: 2, children: 1 },
    baggage: {
      sameBothWays: true,
      departure: { cabin: { weightKg: 7, pieces: 1, perPassenger: true }, checked: { weightKg: 30, pieces: null, perPassenger: true } },
      return: { cabin: { weightKg: 7, pieces: 1, perPassenger: true }, checked: { weightKg: 30, pieces: null, perPassenger: true } },
    },
    fares: [{ ...base.fares[0], regularTotal: 345000, discountedTotal: 328500, breakdown: null }],
    conditions: base.conditions.map((condition) =>
      (condition.id === 'changeable' || condition.id === 'nonrefundable' ? { ...condition, enabled: true } : condition)),
  };
}
