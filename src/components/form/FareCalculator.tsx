import { Copy, Plus, Trash2 } from 'lucide-react';
import { CURRENCIES, formatMoney } from '../../lib/currencyFormatter';
import { farePayingCount, perPassengerFare, withBreakdown, workOutFare } from '../../lib/fareCalculator';
import { createBreakdown, createFare, createId } from '../../lib/quotationFactory';
import { useApp } from '../../state/AppState';
import { patch, updateFare } from '../../state/quotationActions';
import type { FareBreakdown, FareOption } from '../../types/quotation';
import { AmountInput, Button, Field, IconButton, NumberInput, Section, Segmented, TextInput } from '../ui/controls';

const PRICES = [
  { total: 'regularTotal', override: 'regularPerPassengerOverride', label: 'Price before discount, total', placeholder: 'Before discount' },
  { total: 'discountedTotal', override: 'discountedPerPassengerOverride', label: 'Price after discount, total', placeholder: 'After discount' },
] as const;

/** The quick picks from the FlightCalc sheet. */
const DISCOUNTS = [2, 3, 4, 5, 6, 7];

type Mode = 'work-out' | 'typed';

/** Base fare and tax in, both prices out, as on the FlightCalc sheet. */
function WorkOut({ fare }: { fare: FareOption }) {
  const { quotation, settings, update } = useApp();
  const breakdown = fare.breakdown!;
  const paying = farePayingCount(quotation.passengers);
  const working = workOutFare(breakdown, settings.netDiscountPercent);
  const change = (values: Partial<FareBreakdown>) => update((current) => ({
    ...current,
    fares: current.fares.map((item) => (item.id === fare.id && item.breakdown
      ? withBreakdown(item, { ...item.breakdown, ...values }, settings.netDiscountPercent)
      : item)),
  }));
  const money = (amount: number) => formatMoney(amount, fare.currency);
  const each = (amount: number) => {
    const share = perPassengerFare(amount, paying);
    return paying > 1 && share !== null ? `${money(share)} per passenger` : '';
  };
  const discount = breakdown.discountPercent;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Base fare" hint="For all passengers together.">
          {({ id, describedBy }) => (
            <AmountInput id={id} aria-describedby={describedBy} className="text-base font-semibold tabular-nums" placeholder="43,358" value={breakdown.baseFare} onValue={(baseFare) => change({ baseFare })} />
          )}
        </Field>
        <Field label="Tax" hint="For all passengers together.">
          {({ id, describedBy }) => (
            <AmountInput id={id} aria-describedby={describedBy} className="text-base font-semibold tabular-nums" placeholder="100,156" value={breakdown.tax} onValue={(tax) => change({ tax })} />
          )}
        </Field>
      </div>

      <fieldset className="min-w-0">
        <legend className="mb-1.5 text-sm font-medium">Discount on the base fare</legend>
        <div className="flex flex-wrap items-center gap-1.5">
          {DISCOUNTS.map((percent) => (
            <Button
              key={percent}
              size="sm"
              tone={discount === percent ? 'primary' : 'secondary'}
              aria-pressed={discount === percent}
              className="min-w-12"
              onClick={() => change({ discountPercent: percent })}
            >
              {percent}%
            </Button>
          ))}
          <label className="ml-1 flex items-center gap-1.5 text-sm text-muted">
            Other
            <NumberInput decimals className="h-8 w-16 text-center text-sm" aria-label="Other discount percentage" value={DISCOUNTS.includes(discount ?? -1) ? null : discount} onValue={(discountPercent) => change({ discountPercent })} />
            %
          </label>
        </div>
      </fieldset>

      <div aria-live="polite" className="rounded-control border border-line bg-sunken px-3 py-2.5 text-[15px]">
        {working ? (
          <dl className="grid grid-cols-[auto_1fr] items-baseline gap-x-4 gap-y-1">
            <dt className="text-muted">Before discount</dt>
            <dd className="tabular-nums"><strong>{money(working.regular)}</strong> <span className="text-sm text-muted">{each(working.regular)}</span></dd>
            <dt className="text-muted">After discount</dt>
            <dd className="tabular-nums"><strong>{money(working.discounted)}</strong> <span className="text-sm text-muted">{each(working.discounted)}</span></dd>
            <dt className="text-sm text-muted">Margin</dt>
            <dd className={`text-sm tabular-nums ${working.margin < 0 ? 'font-semibold text-danger' : 'text-muted'}`}>
              {money(working.margin)} over the {settings.netDiscountPercent}% net price. Not shown to the customer.
            </dd>
          </dl>
        ) : <p className="text-sm text-muted">Type the base fare and the tax to see both prices.</p>}
      </div>

      <details className="text-sm">
        <summary className="cursor-pointer font-medium text-brand-700">AIT, markup and card charge</summary>
        <div className="mt-3 grid gap-4 sm:grid-cols-3">
          <Field label="AIT %" hint={`Usually ${settings.aitPercent}.`}>
            {({ id, describedBy }) => (
              <NumberInput decimals id={id} aria-describedby={describedBy} value={breakdown.aitPercent} onValue={(aitPercent) => change({ aitPercent })} />
            )}
          </Field>
          <Field label="Markup, total" hint="Added after the discount.">
            {({ id, describedBy }) => (
              <AmountInput id={id} aria-describedby={describedBy} placeholder="0" value={breakdown.markup} onValue={(markup) => change({ markup })} />
            )}
          </Field>
          <Field label="Card machine charge %" hint="Only when paying by card.">
            {({ id, describedBy }) => (
              <NumberInput decimals id={id} aria-describedby={describedBy} placeholder="0" value={breakdown.posChargePercent} onValue={(posChargePercent) => change({ posChargePercent })} />
            )}
          </Field>
        </div>
      </details>
    </div>
  );
}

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
      return next === 'typed' ? { ...item, breakdown: null } : withBreakdown(item, createBreakdown(settings), settings.netDiscountPercent);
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
    <Section id="fare" title="Fare">
      <datalist id="fare-names">
        {['Economy Class', 'Premium Economy Class', 'Business Class', 'Student Fare'].map((name) => <option key={name} value={name} />)}
      </datalist>
      <datalist id="payment-names">
        {['Cash / NPSB Bank Transfer', 'Cash', 'NPSB Bank Transfer', 'Card', 'bKash', 'EMI'].map((name) => <option key={name} value={name} />)}
      </datalist>
      <ul className="space-y-3">
        {fares.map((fare, index) => <FareFields key={fare.id} fare={fare} index={index} isOnly={fares.length === 1} />)}
      </ul>
      <Button className={fares.length > 0 ? 'mt-4' : ''} icon={Plus} onClick={addOption}>{fares.length > 0 ? 'Add Another Price Option' : 'Add Fare'}</Button>
    </Section>
  );
}
