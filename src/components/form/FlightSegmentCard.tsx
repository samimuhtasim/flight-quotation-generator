import { ArrowDown, ArrowUp, Copy, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { airlineFromFlightNumber, searchAirlines } from '../../lib/airlineLookup';
import { addDays, daysBetween } from '../../lib/dateFormatter';
import { useApp } from '../../state/AppState';
import { duplicateSegment, moveSegment, removeSegment, updateSegment } from '../../state/quotationActions';
import type { FlightSegment, JourneyStart } from '../../types/quotation';
import { Combobox } from '../ui/Combobox';
import { Field, IconButton, TextInput, TimeInput } from '../ui/controls';
import { AirportInput } from './AirportInput';

const ARRIVAL_DAYS = [
  { days: 0, label: 'Same day' },
  { days: 1, label: 'Next day' },
  { days: 2, label: 'After 2 days' },
];

function TimeField({ label, value, onValue }: { label: string; value: string; onValue: (value: string) => void }) {
  const [invalid, setInvalid] = useState(false);
  return (
    <Field label={label} error={invalid ? 'Try 10:45 PM' : undefined}>
      {({ id, describedBy }) => <TimeInput id={id} aria-describedby={describedBy} value={value} onValue={onValue} onProblem={setInvalid} />}
    </Field>
  );
}

interface CardProps {
  segment: FlightSegment;
  title: string;
  isFirst: boolean;
  isLast: boolean;
  /** Multi city trips only: whether the automatic rule joins this flight to the one before it. */
  journey?: { continues: boolean };
}

export function FlightSegmentCard({ segment, title, isFirst, isLast, journey }: CardProps) {
  const { update, recents } = useApp();
  const set = (values: Partial<FlightSegment>) => update(updateSegment(segment.id, values));
  const offset = daysBetween(segment.departureDate, segment.arrivalDate);
  // Sized by the card, not the window, because the preview takes part of the window.
  const row = 'grid grid-cols-2 gap-2 @sm:grid-cols-[minmax(8.25rem,1fr)_6.25rem_4rem]';

  return (
    <li id={`segment-${segment.id}`} className="@container scroll-mt-24 rounded-xl border border-line bg-sunken">
      <header className="flex items-center justify-between gap-2 border-b border-line py-1.5 pl-3 pr-1.5">
        <h4 className="truncate text-sm font-semibold">{title}</h4>
        <div className="flex">
          <IconButton icon={ArrowUp} label={`Move ${title} up`} disabled={isFirst} onClick={() => update(moveSegment(segment.id, -1))} />
          <IconButton icon={ArrowDown} label={`Move ${title} down`} disabled={isLast} onClick={() => update(moveSegment(segment.id, 1))} />
          <IconButton icon={Copy} label={`Duplicate ${title}`} onClick={() => update(duplicateSegment(segment.id))} />
          <IconButton danger icon={Trash2} label={`Delete ${title}`} onClick={() => update(removeSegment(segment.id))} />
        </div>
      </header>

      <div className="space-y-4 p-3">
        <div className="grid gap-x-5 gap-y-4 @2xl:grid-cols-2">
          <fieldset className="min-w-0 space-y-2">
            <legend className="sr-only">Departure</legend>
            <AirportInput
              label="From"
              value={{ city: segment.originCity, code: segment.originCode }}
              onValue={({ city, code }) => set({ originCity: city, originCode: code })}
            />
            <div className={row}>
              <Field label="Departs">
                {({ id }) => (
                  <input
                    id={id}
                    type="date"
                    max="2099-12-31"
                    className="field px-2"
                    value={segment.departureDate}
                    onChange={(event) => {
                      const departureDate = event.target.value;
                      // Keep "next day" as next day when the departure date moves.
                      set(offset !== null && departureDate
                        ? { departureDate, arrivalDate: addDays(departureDate, offset) }
                        : { departureDate });
                    }}
                  />
                )}
              </Field>
              <TimeField label="Time" value={segment.departureTime} onValue={(departureTime) => set({ departureTime })} />
              <Field label="Terminal" className="col-span-2 @sm:col-span-1">
                {({ id }) => <TextInput id={id} className="px-2" value={segment.departureTerminal} onValue={(departureTerminal) => set({ departureTerminal })} />}
              </Field>
            </div>
          </fieldset>

          <fieldset className="min-w-0 space-y-2">
            <legend className="sr-only">Arrival</legend>
            <AirportInput
              label="To"
              value={{ city: segment.destinationCity, code: segment.destinationCode }}
              onValue={({ city, code }) => set({ destinationCity: city, destinationCode: code })}
            />
            <div className={row}>
              <Field label="Lands">
                {({ id }) => (
                  <input
                    id={id}
                    type="date"
                    max="2099-12-31"
                    className="field px-2"
                    value={segment.arrivalDate}
                    onChange={(event) => set({ arrivalDate: event.target.value })}
                  />
                )}
              </Field>
              <TimeField label="Time" value={segment.arrivalTime} onValue={(arrivalTime) => set({ arrivalTime })} />
              <Field label="Terminal" className="col-span-2 @sm:col-span-1">
                {({ id }) => <TextInput id={id} className="px-2" value={segment.arrivalTerminal} onValue={(arrivalTerminal) => set({ arrivalTerminal })} />}
              </Field>
            </div>
            {segment.departureDate && (
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Set the landing date">
                {ARRIVAL_DAYS.map(({ days, label }) => (
                  <button
                    key={days}
                    type="button"
                    aria-pressed={offset === days}
                    className={`rounded-lg border px-2 py-1 text-[13px] font-medium transition-colors ${offset === days
                      ? 'border-brand-600 bg-brand-50 text-brand-800'
                      : 'border-line-strong bg-surface text-muted hover:border-muted'}`}
                    onClick={() => set({ arrivalDate: addDays(segment.departureDate, days) })}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </fieldset>
        </div>

        <div className={`grid grid-cols-[minmax(0,1fr)_8rem] gap-2 ${journey ? '@2xl:grid-cols-[minmax(0,1fr)_8rem_minmax(0,1.2fr)]' : ''}`}>
          <Field label="Airline">
            {({ id }) => (
              <Combobox
                id={id}
                listLabel="Airlines"
                placeholder="Optional"
                value={segment.airline}
                onValue={(airline) => set({ airline })}
                search={(query) => searchAirlines(query, recents.airlines).map((name) => ({ key: name, label: name }))}
                onPick={(option) => set({ airline: option.label })}
              />
            )}
          </Field>
          <Field label="Flight number">
            {({ id }) => (
              <TextInput
                id={id}
                className="uppercase placeholder:normal-case"
                placeholder="Optional"
                value={segment.flightNumber}
                onValue={(text) => set({ flightNumber: text.toUpperCase() })}
                onBlur={() => {
                  const airline = segment.airline ? '' : airlineFromFlightNumber(segment.flightNumber);
                  if (airline) set({ airline });
                }}
              />
            )}
          </Field>
          {journey && (
            <Field label="Journey" className="col-span-2 @2xl:col-span-1">
              {({ id }) => (
                <select
                  id={id}
                  className="field"
                  value={segment.journeyStart}
                  onChange={(event) => set({ journeyStart: event.target.value as JourneyStart })}
                >
                  <option value="auto">{journey.continues ? 'Automatic: same journey' : 'Automatic: new journey'}</option>
                  <option value="new">Starts a new journey</option>
                  <option value="same">Same journey as the flight above</option>
                </select>
              )}
            </Field>
          )}
        </div>
      </div>
    </li>
  );
}
