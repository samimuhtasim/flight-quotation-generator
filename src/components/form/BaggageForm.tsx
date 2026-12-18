import { formatBaggageItem } from '../../lib/baggageFormatter';
import { useApp } from '../../state/AppState';
import { setSameBaggage, updateBaggage } from '../../state/quotationActions';
import type { Direction } from '../../types/quotation';
import { Checkbox, Field, NumberInput, Section } from '../ui/controls';

const KINDS = [
  { kind: 'cabin', label: 'Cabin baggage' },
  { kind: 'checked', label: 'Checked baggage' },
] as const;

function AllowanceFields({ direction, heading }: { direction: Direction; heading?: string }) {
  const { quotation, update } = useApp();
  const allowance = quotation.baggage[direction];
  return (
    <div className="space-y-3">
      {heading && <h3 className="font-semibold">{heading}</h3>}
      {KINDS.map(({ kind, label }) => {
        const item = allowance[kind];
        const text = formatBaggageItem(item);
        return (
          <fieldset key={kind} className="min-w-0 rounded-xl border border-line bg-sunken p-3">
            <legend className="sr-only">{label}</legend>
            <div className="mb-2 flex flex-wrap justify-between gap-x-3">
              <span className="text-sm font-semibold">{label}</span>
              <span className="text-sm text-muted">{text || 'Not added'}</span>
            </div>
            <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-[7rem_9rem_minmax(0,1fr)]">
              <Field label="Pieces">
                {({ id }) => (
                  <NumberInput id={id} placeholder="Optional" value={item.pieces} onValue={(pieces) => update(updateBaggage(direction, kind, { pieces }))} />
                )}
              </Field>
              <Field label={item.pieces === null ? 'Weight (Kg)' : 'Kg per piece'}>
                {({ id }) => (
                  <NumberInput id={id} decimals placeholder="Optional" value={item.weightKg} onValue={(weightKg) => update(updateBaggage(direction, kind, { weightKg }))} />
                )}
              </Field>
              <Checkbox
                className="col-span-2 sm:col-span-1 sm:pb-2"
                checked={item.perPassenger}
                onChange={(perPassenger) => update(updateBaggage(direction, kind, { perPassenger }))}
              >
                Per passenger
              </Checkbox>
            </div>
          </fieldset>
        );
      })}
    </div>
  );
}

export function BaggageForm() {
  const { quotation, update } = useApp();
  const { baggage, tripType } = quotation;
  const twoWay = tripType === 'round-trip' || tripType === 'open-jaw';
  const separate = twoWay && !baggage.sameBothWays;
  return (
    <Section id="baggage" title="Baggage" hint="Leave anything you do not know empty. It stays out of the quotation.">
      <div className="space-y-4">
        {twoWay && (
          <Checkbox checked={baggage.sameBothWays} onChange={(same) => update(setSameBaggage(same))}>Same Allowance Both Ways</Checkbox>
        )}
        <AllowanceFields direction="departure" heading={separate ? 'Departure Flight' : undefined} />
        {separate && <AllowanceFields direction="return" heading="Return Flight" />}
      </div>
    </Section>
  );
}
