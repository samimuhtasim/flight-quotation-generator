import { checkedConcept, formatBaggageItem, MAX_PIECE_KG, STANDARD_PIECE_KG } from '../../lib/baggageFormatter';
import { useApp } from '../../state/AppState';
import { setSameBaggage, updateBaggage } from '../../state/quotationActions';
import type { BaggageItem, Direction } from '../../types/quotation';
import { Checkbox, Field, NumberInput, Section, Segmented } from '../ui/controls';

const KINDS = [
  { kind: 'cabin', label: 'Cabin baggage' },
  { kind: 'checked', label: 'Checked baggage' },
] as const;

/** Checked baggage: pieces of 23Kg each, or one total weight with no piece over 30Kg. */
function CheckedFields({ direction, item }: { direction: Direction; item: BaggageItem }) {
  const { update } = useApp();
  const concept = checkedConcept(item);
  const change = (values: Partial<BaggageItem>) => update(updateBaggage(direction, 'checked', values));
  const heavy = concept === 'piece' && item.weightKg !== null && item.weightKg > MAX_PIECE_KG;
  return (
    <div className="space-y-3">
      <Segmented
        label="Checked baggage counted by"
        value={concept}
        options={[{ value: 'piece', label: 'Piece concept' }, { value: 'weight', label: 'Weight concept' }]}
        onChange={(next) => change(next === 'piece'
          ? { concept: 'piece', pieces: item.pieces ?? 1, weightKg: null }
          : { concept: 'weight', pieces: null, weightKg: null })}
      />
      <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-[7rem_9rem_minmax(0,1fr)]">
        {concept === 'piece' ? (
          <>
            <Field label="Pieces">
              {({ id }) => <NumberInput id={id} placeholder="1" value={item.pieces} onValue={(pieces) => change({ pieces })} />}
            </Field>
            <Field label="Kg each" error={heavy ? `Over ${MAX_PIECE_KG}Kg` : undefined}>
              {({ id }) => (
                <NumberInput id={id} decimals placeholder={String(STANDARD_PIECE_KG)} aria-invalid={heavy} value={item.weightKg} onValue={(weightKg) => change({ weightKg })} />
              )}
            </Field>
          </>
        ) : (
          <Field label="Weight (Kg)" className="col-span-2 sm:col-span-2">
            {({ id }) => <NumberInput id={id} decimals placeholder="30" className="sm:max-w-36" value={item.weightKg} onValue={(weightKg) => change({ weightKg })} />}
          </Field>
        )}
        <Checkbox className="col-span-2 sm:col-span-1 sm:pb-2" checked={item.perPassenger} onChange={(perPassenger) => change({ perPassenger })}>
          Per passenger
        </Checkbox>
      </div>
      <p className="text-[13px] text-muted">
        {concept === 'piece'
          ? `Each piece is ${STANDARD_PIECE_KG}Kg unless you type another weight. No piece can be over ${MAX_PIECE_KG}Kg.`
          : `Over ${MAX_PIECE_KG}Kg, the quotation adds that no single piece can weigh more than ${MAX_PIECE_KG}Kg.`}
      </p>
    </div>
  );
}

function AllowanceFields({ direction, heading }: { direction: Direction; heading?: string }) {
  const { quotation, update } = useApp();
  const allowance = quotation.baggage[direction];
  return (
    <div className="space-y-3">
      {heading && <h3 className="font-semibold">{heading}</h3>}
      {KINDS.map(({ kind, label }) => {
        const item = allowance[kind];
        const text = formatBaggageItem(item, kind);
        return (
          <fieldset key={kind} className="min-w-0 rounded-xl border border-line bg-sunken p-3">
            <legend className="sr-only">{label}</legend>
            <div className="mb-2 flex flex-wrap justify-between gap-x-3">
              <span className="text-sm font-semibold">{label}</span>
              <span className="text-sm text-muted">{text || 'Not added'}</span>
            </div>
            {kind === 'checked' ? <CheckedFields direction={direction} item={item} /> : (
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
            )}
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
