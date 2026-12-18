import { Copy, Plus, Trash2 } from 'lucide-react';
import { CURRENCIES, formatMoney } from '../../lib/currencyFormatter';
import { farePayingCount, perPassengerFare } from '../../lib/fareCalculator';
import { createBreakdown, createFare, createId } from '../../lib/quotationFactory';
import { useApp } from '../../state/AppState';
import { patch, updateFare } from '../../state/quotationActions';
import type { FareOption } from '../../types/quotation';
import { AmountInput, Button, Field, IconButton, Section, Segmented, TextInput } from '../ui/controls';
import { WorkOut } from './FareWorkOut';
import { PaymentSelect } from './PaymentSelect';

const PRICES = [
  { total: 'regularTotal', override: 'regularPerPassengerOverride', label: 'Price before discount, total', placeholder: 'Before discount' },
  { total: 'discountedTotal', override: 'discountedPerPassengerOverride', label: 'Price after discount, total', placeholder: 'After discount' },
] as const;

type Mode = 'work-out' | 'typed';

/** Prices typed in by hand, or read from a screenshot. */
function TypedPrices({ fare, set }: { fare: FareOption; set: (values: Partial<FareOption>) => void }) {
  const { quotation } = useApp();
  const paying = farePayingCount(quotation.passengers);
  return (
    <div className="space-y-2">
      <div className="grid gap-4 sm:grid-cols-2">
        {PRICES.map(({ total, override, label, placeholder }) => {
          const worked = perPassengerFare(fare[total], paying);
          return (
            <div key={total} className="space-y-2">
              <Field label={label}>
                {({ id }) => (
                  <AmountInput id={id} className="text-base font-semibold tabular-nums" placeholder={placeholder} value={fare[total]} onValue={(amount) => set({ [total]: amount })} />
                )}
              </Field>
              {fare[total] !== null && (
                <Field
                  label="Per passenger"
                  hint={fare[override] === null
                    ? worked === null ? 'Add passengers to work this out.' : `${formatMoney(fare[total]!, fare.currency)} divided by ${paying}. Type to replace it.`
                    : 'Typed by hand. Clear it to work it out again.'}
                >
                  {({ id, describedBy }) => (
                    <AmountInput
                      id={id}
                      aria-describedby={describedBy}
                      className="tabular-nums"
                      placeholder={worked === null ? '' : new Intl.NumberFormat('en-US').format(worked)}
                      value={fare[override]}
                      onValue={(amount) => set({ [override]: amount })}
                    />
                  )}
                </Field>
              )}
            </div>
          );
        })}
      </div>
      <p className="text-sm text-muted">With only one price, fill in either box. The quotation then shows one price.</p>
    </div>
  );
}

function FareFields({ fare, index, isOnly }: { fare: FareOption; index: number; isOnly: boolean }) {
  const { update, settings } = useApp();
  const set = (values: Partial<FareOption>) => update(updateFare(fare.id, values));
  const currencies = CURRENCIES.some((code) => code === fare.currency) ? CURRENCIES : [fare.currency, ...CURRENCIES];
  const name = fare.label || `Option ${index + 1}`;
  const mode: Mode = fare.breakdown ? 'work-out' : 'typed';
  const switchTo = (next: Mode) => update((current) => ({
    ...current,
    fares: current.fares.map((item) => {
      if (item.id !== fare.id) return item;
      // Typed prices stay underneath, so switching back shows them again.
      return { ...item, breakdown: next === 'typed' ? null : item.breakdown ?? createBreakdown(settings) };
    }),
  }));

  return (
    <li className={isOnly ? '' : 'rounded-xl border border-line bg-sunken'}>
      {!isOnly && (
        <header className="flex items-center justify-between gap-2 border-b border-line py-1.5 pl-3 pr-1.5">
          <h3 className="truncate text-sm font-semibold">{name}</h3>
          <div className="flex">
            <IconButton
              icon={Copy}
              label={`Duplicate ${name}`}
              onClick={() => update((current) => ({
                ...current,
                fares: current.fares.flatMap((item) => (item.id === fare.id ? [item, { ...item, id: createId('fare') }] : [item])),
              }))}
            />
            <IconButton
              danger
              icon={Trash2}
              label={`Delete ${name}`}
              onClick={() => update((current) => ({ ...current, fares: current.fares.filter((item) => item.id !== fare.id) }))}
            />
          </div>
        </header>
      )}
      <div className={`space-y-4 ${isOnly ? '' : 'p-3'}`}>
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_8rem]">
          <Field label="Fare name">
            {({ id }) => (
              <TextInput id={id} list="fare-names" placeholder="Optional, such as Business Class" value={fare.label} onValue={(label) => set({ label })} />
            )}
          </Field>
          <Field label="Currency">
            {({ id }) => (
              <select id={id} className="field" value={fare.currency} onChange={(event) => set({ currency: event.target.value })}>
                {currencies.map((code) => <option key={code}>{code}</option>)}
              </select>
            )}
          </Field>
        </div>

        <Segmented<Mode>
          label={`How to price ${name}`}
          value={mode}
          onChange={switchTo}
          options={[{ value: 'work-out', label: 'From base fare and tax' }, { value: 'typed', label: 'Type the prices' }]}
        />
        {mode === 'work-out' ? <WorkOut fare={fare} /> : <TypedPrices fare={fare} set={set} />}

        <Field label="Payment method" hint="Printed next to the price after discount.">
          {({ id }) => <PaymentSelect id={id} value={fare.paymentDescription} onValue={(paymentDescription) => set({ paymentDescription })} />}
        </Field>
        <Field label="Conditions for this fare, one per line">
          {({ id }) => (
            <textarea id={id} rows={2} className="field" placeholder="Non-refundable." value={fare.conditions} onChange={(event) => set({ conditions: event.target.value })} />
          )}
        </Field>
      </div>
    </li>
  );
}

export function FareCalculator() {
  const { quotation, update, settings } = useApp();
  const { fares } = quotation;
  const addOption = () => {
    const last = fares[fares.length - 1];
    const fresh = createFare(settings, last && { currency: last.currency, paymentDescription: last.paymentDescription });
    update(patch({ fares: [...fares, fresh] }));
  };
  return (
    <Section id="fare" title="Fare">
      <datalist id="fare-names">
        {['Economy Class', 'Premium Economy Class', 'Business Class', 'Student Fare'].map((name) => <option key={name} value={name} />)}
      </datalist>
      <ul className="space-y-3">
        {fares.map((fare, index) => <FareFields key={fare.id} fare={fare} index={index} isOnly={fares.length === 1} />)}
      </ul>
      <Button className={fares.length > 0 ? 'mt-4' : ''} icon={Plus} onClick={addOption}>{fares.length > 0 ? 'Add Another Price Option' : 'Add Fare'}</Button>
    </Section>
  );
}
