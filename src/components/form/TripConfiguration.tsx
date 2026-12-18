import { RotateCcw } from 'lucide-react';
import { buildAutoRoute } from '../../lib/routeBuilder';
import { useApp } from '../../state/AppState';
import { patch, setTripType } from '../../state/quotationActions';
import { CABIN_CLASSES, type CabinClass, type TripType } from '../../types/quotation';
import { Button, Field, Section, Segmented, TextInput } from '../ui/controls';
import { AirlineSelector } from './AirlineSelector';

export const TRIP_LABELS: Record<TripType, string> = {
  'one-way': 'One Way',
  'round-trip': 'Round Trip',
  'multi-city': 'Multi City',
  'open-jaw': 'Open Jaw',
};

export function TripConfiguration() {
  const { quotation, update } = useApp();
  const automatic = buildAutoRoute(quotation);
  return (
    <Section id="trip" title="Trip">
      <div className="space-y-4">
        <Segmented
          label="Trip type"
          stacked
          value={quotation.tripType}
          options={(Object.keys(TRIP_LABELS) as TripType[]).map((value) => ({ value, label: TRIP_LABELS[value] }))}
          onChange={(value) => update(setTripType(value))}
        />
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_12rem]">
          <AirlineSelector />
          <Field label="Cabin class">
            {({ id }) => (
              <select
                id={id}
                className="field"
                value={quotation.cabinClass}
                onChange={(event) => update(patch({ cabinClass: event.target.value as CabinClass }))}
              >
                {CABIN_CLASSES.map((name) => <option key={name}>{name}</option>)}
              </select>
            )}
          </Field>
        </div>
        <Field
          label="Route heading"
          hint={quotation.routeHeadingOverride ? undefined : 'Built from your flights. Type here to replace it.'}
        >
          {({ id, describedBy }) => (
            <div className="flex gap-2">
              <TextInput
                id={id}
                aria-describedby={describedBy}
                placeholder={automatic || 'DAC - KUL - DAC'}
                value={quotation.routeHeadingOverride}
                onValue={(routeHeadingOverride) => update(patch({ routeHeadingOverride }))}
              />
              {quotation.routeHeadingOverride && (
                <Button icon={RotateCcw} onClick={() => update(patch({ routeHeadingOverride: '' }))}>Use automatic</Button>
              )}
            </div>
          )}
        </Field>
      </div>
    </Section>
  );
}
