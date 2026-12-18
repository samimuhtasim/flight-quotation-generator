import { Copy, Plus, Trash2 } from 'lucide-react';
import { CURRENCIES, formatMoney } from '../../lib/currencyFormatter';
import { farePayingCount, perPassengerFare } from '../../lib/fareCalculator';
import { createFare, createId } from '../../lib/quotationFactory';
import { useApp } from '../../state/AppState';
import { patch, updateFare } from '../../state/quotationActions';
import type { FareOption } from '../../types/quotation';
import { AmountInput, Button, Field, IconButton, Section, TextInput } from '../ui/controls';

const PRICES = [
  { total: 'regularTotal', override: 'regularPerPassengerOverride', label: 'Regular fare, total', placeholder: 'Before discount' },
  { total: 'discountedTotal', override: 'discountedPerPassengerOverride', label: 'Discounted fare, total', placeholder: 'After discount' },
] as const;

function FareFields({ fare, index, isOnly }: { fare: FareOption; index: number; isOnly: boolean }) {
  const { quotation, update } = useApp();
  const paying = farePayingCount(quotation.passengers);
  const set = (values: Partial<FareOption>) => update(updateFare(fare.id, values));
  const currencies = CURRENCIES.some((code) => code === fare.currency) ? CURRENCIES : [fare.currency, ...CURRENCIES];
  const name = fare.label || `Option ${index + 1}`;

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
                      : 'Entered by hand. Clear it to work it out again.'}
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

        <Field label="Payment description">
          {({ id }) => (
            <TextInput id={id} list="payment-names" placeholder="Cash / NPSB Bank Transfer" value={fare.paymentDescription} onValue={(paymentDescription) => set({ paymentDescription })} />
          )}
        </Field>
        <Field label="Conditions for this fare, one per line">
          {({ id }) => (
            <textarea id={id} rows={2} className="field" placeholder="Nonrefundable." value={fare.conditions} onChange={(event) => set({ conditions: event.target.value })} />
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
    <Section id="fare" title="Fare" hint="With only one fare, use either box. The quotation then shows one price.">
      <datalist id="fare-names">
        {['Economy Class', 'Premium Economy Class', 'Business Class', 'Student Fare'].map((name) => <option key={name} value={name} />)}
      </datalist>
      <datalist id="payment-names">
        {['Cash / NPSB Bank Transfer', 'Cash', 'NPSB Bank Transfer', 'Card', 'bKash', 'EMI'].map((name) => <option key={name} value={name} />)}
      </datalist>
      <ul className="space-y-3">
        {fares.map((fare, index) => <FareFields key={fare.id} fare={fare} index={index} isOnly={fares.length === 1} />)}
      </ul>
      <Button className={fares.length > 0 ? 'mt-4' : ''} icon={Plus} onClick={addOption}>{fares.length > 0 ? 'Add Fare Option' : 'Add Fare'}</Button>
    </Section>
  );
}
