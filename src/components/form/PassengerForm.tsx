import { Plus, Trash2 } from 'lucide-react';
import { farePayingCount, totalPassengers } from '../../lib/fareCalculator';
import { fold } from '../../lib/airportLookup';
import { createId } from '../../lib/quotationFactory';
import { buildPassengerLine } from '../../lib/quotationFormatter';
import { useApp } from '../../state/AppState';
import { patchPassengers } from '../../state/quotationActions';
import type { ExtraPassengerGroup } from '../../types/quotation';
import { Combobox } from '../ui/Combobox';
import { Button, Checkbox, Field, IconButton, NumberInput, Section, Stepper, TextInput } from '../ui/controls';

const LABELS = ['Student', 'Dependant', 'Spouse', 'Senior', 'Labour', 'Seaman'];
const AGES = [
  { key: 'adults', label: 'Adults' },
  { key: 'children', label: 'Children' },
  { key: 'infants', label: 'Infants' },
] as const;

export function PassengerForm() {
  const { quotation, update } = useApp();
  const { passengers } = quotation;
  const { extraGroups } = passengers;
  const automatic = buildPassengerLine({ ...passengers, descriptionOverride: '' }, quotation.cabinClass);
  const paying = farePayingCount(passengers);

  const setGroup = (id: string, values: Partial<ExtraPassengerGroup>) => update(patchPassengers({
    extraGroups: extraGroups.map((group) => (group.id === id ? { ...group, ...values } : group)),
  }));

  return (
    <Section
      id="passengers"
      title="Passengers"
      action={(
        <Button
          size="sm"
          tone="quiet"
          icon={Plus}
          onClick={() => update(patchPassengers({ extraGroups: [...extraGroups, { id: createId('pax'), label: '', count: 1 }] }))}
        >
          Add another type
        </Button>
      )}
    >
      <div className="space-y-4">
        <div className="grid grid-cols-3 gap-2 sm:gap-4">
          {AGES.map(({ key, label }) => (
            <Field key={key} label={label}>
              {({ id }) => <Stepper id={id} label={label} value={passengers[key]} onValue={(count) => update(patchPassengers({ [key]: count }))} />}
            </Field>
          ))}
        </div>

        {extraGroups.length > 0 && (
          <ul className="space-y-2">
            {extraGroups.map((group) => (
              <li key={group.id} className="grid grid-cols-[minmax(0,1fr)_8rem_2rem] items-center gap-2">
                <Combobox
                  aria-label="Passenger type"
                  listLabel="Passenger types"
                  placeholder="Student, Dependant"
                  value={group.label}
                  onValue={(label) => setGroup(group.id, { label })}
                  search={(query) => LABELS.filter((label) => fold(label).startsWith(fold(query))).map((label) => ({ key: label, label }))}
                  onPick={(option) => setGroup(group.id, { label: option.label })}
                />
                <Stepper label={group.label || 'Passengers of this type'} value={group.count} onValue={(count) => setGroup(group.id, { count })} />
                <IconButton
                  danger
                  icon={Trash2}
                  label={`Remove ${group.label || 'this passenger type'}`}
                  onClick={() => update(patchPassengers({ extraGroups: extraGroups.filter((item) => item.id !== group.id) }))}
                />
              </li>
            ))}
          </ul>
        )}

        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_12rem]">
          <Field label="Passenger description">
            {({ id }) => (
              <TextInput
                id={id}
                placeholder={automatic || '2 Adults, 1 Child'}
                value={passengers.descriptionOverride}
                onValue={(descriptionOverride) => update(patchPassengers({ descriptionOverride }))}
              />
            )}
          </Field>
          <Field label="Fare paying passengers">
            {({ id }) => (
              <NumberInput
                id={id}
                placeholder={String(paying)}
                value={passengers.farePayingOverride}
                onValue={(farePayingOverride) => update(patchPassengers({ farePayingOverride }))}
              />
            )}
          </Field>
        </div>
        {passengers.infants > 0 && passengers.farePayingOverride === null && (
          <Checkbox checked={passengers.infantsPayFare} onChange={(infantsPayFare) => update(patchPassengers({ infantsPayFare }))}>
            Count infants when dividing the fare
          </Checkbox>
        )}
        {totalPassengers(passengers) > 0 && (
          <p className="text-sm text-muted">
            The total fare is divided by {paying} {paying === 1 ? 'passenger' : 'passengers'}
            {passengers.infants > 0 && !passengers.infantsPayFare && passengers.farePayingOverride === null ? ', leaving infants out' : ''}.
          </p>
        )}
      </div>
    </Section>
  );
}
