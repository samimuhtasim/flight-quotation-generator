/**
 * Prices worked out from base fare and tax, and the margin box for quotation sharers.
 * The margin box needs the unlocked commission list and never reaches the quotation.
 */
import { EyeOff } from 'lucide-react';
import { findAirlineByCode } from '../../lib/airlineLookup';
import { AIT_PERCENT, DIRECTION_LABELS, SOURCE_LABELS, tripAirline, tripDirection, workOutMargin } from '../../lib/commission';
import { formatMoney } from '../../lib/currencyFormatter';
import { evaluateAmount, farePayingCount, farePrices } from '../../lib/fareCalculator';
import { useApp } from '../../state/AppState';
import { useCommissionList } from '../../state/commissionStore';
import type { CommissionChoice, CommissionDirection, FareBreakdown, FareOption, FareSource } from '../../types/quotation';
import { Button, Field, NumberInput, Segmented, TextInput } from '../ui/controls';

/** The quick picks from the FlightCalc sheet. */
const DISCOUNTS = [2, 3, 4, 5, 6, 7];

function useBreakdownChange(fare: FareOption) {
  const { update } = useApp();
  return (values: Partial<FareBreakdown>) => update((current) => ({
    ...current,
    fares: current.fares.map((item) => (item.id === fare.id && item.breakdown ? { ...item, breakdown: { ...item.breakdown, ...values } } : item)),
  }));
}

/** A box that takes a number or a sum, and says what it came to. */
function AmountSum({ label, value, onValue, each, paying, currency, placeholder }: {
  label: string; value: string; onValue: (value: string) => void; each: boolean; paying: number; currency: string; placeholder: string;
}) {
  const amount = evaluateAmount(value);
  const wrong = value.trim() !== '' && amount === null;
  let hint = each ? 'For one passenger. A sum such as 21679+500 works.' : 'For everyone together. A sum such as 21679*2 works.';
  if (amount !== null && each) {
    hint = paying > 0
      ? `${formatMoney(amount, currency)} x ${paying} ${paying === 1 ? 'passenger' : 'passengers'} = ${formatMoney(amount * paying, currency)}`
      : 'Add passengers to work out the total.';
  } else if (amount !== null && /[*/+x×()-]/i.test(value.replace(/^\s*-/, ''))) {
    hint = `Comes to ${formatMoney(amount, currency)}`;
  }
  return (
    <Field label={label} hint={wrong ? undefined : hint} error={wrong ? 'Not a number or a sum. Use digits and + - * / only.' : undefined}>
      {({ id, describedBy }) => (
        <TextInput
          id={id}
          aria-describedby={describedBy}
          aria-invalid={wrong}
          autoComplete="off"
          spellCheck={false}
          className="text-base font-semibold tabular-nums"
          placeholder={placeholder}
          value={value}
          onValue={onValue}
        />
      )}
    </Field>
  );
}

/** Supplier payable and margin. Only for whoever has opened the commission list. */
function MarginBox({ fare }: { fare: FareOption }) {
  const list = useCommissionList();
  const { quotation } = useApp();
  const change = useBreakdownChange(fare);
  if (!list || !fare.breakdown) return null;
  const choice = fare.breakdown.commission;
  const setChoice = (values: Partial<CommissionChoice>) => change({ commission: { ...choice, ...values } });
  const paying = farePayingCount(quotation.passengers);
  const working = workOutMargin(fare, quotation, list, paying);
  const autoAirline = tripAirline(quotation);
  const autoDirection = tripDirection(quotation.segments);
  const airlineName = (code: string) => `${code} ${findAirlineByCode(code)?.name ?? ''}`.trim();
  const listed = working?.row && working.direction ? working.row.commission[working.direction].percent : null;
  const money = (amount: number) => formatMoney(amount, fare.currency);
  const good = working !== null && !working.needsSource && working.margin > 0;

  return (
    <section aria-label="Margin" className="space-y-3 rounded-control border-2 border-dashed border-line-strong p-3">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">Margin</h3>
        <span className="flex items-center gap-1.5 text-[13px] text-muted"><EyeOff aria-hidden className="size-3.5" />Only on this screen. Never in the quotation.</span>
      </header>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_7rem]">
        <Field label="Airline">
          {({ id }) => (
            <select id={id} className="field" value={choice.airline ?? ''} onChange={(event) => setChoice({ airline: event.target.value || null, percent: null })}>
              <option value="">{autoAirline ? `From the flights: ${airlineName(autoAirline)}` : 'From the flights: not known yet'}</option>
              {[...list.rows].sort((a, b) => a.airline.localeCompare(b.airline)).map((row) => (
                <option key={row.airline} value={row.airline}>{airlineName(row.airline)}{row.active ? '' : ' (Deactive)'}</option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Direction">
          {({ id }) => (
            <select id={id} className="field" value={choice.direction ?? ''} onChange={(event) => setChoice({ direction: (event.target.value || null) as CommissionDirection | null, percent: null })}>
              <option value="">{autoDirection ? `From the route: ${DIRECTION_LABELS[autoDirection]}` : 'From the route: add flights'}</option>
              {(Object.keys(DIRECTION_LABELS) as CommissionDirection[]).map((direction) => (
                <option key={direction} value={direction}>{DIRECTION_LABELS[direction]}</option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Commission %" hint={choice.percent === null ? 'From the list' : 'Typed in'}>
          {({ id, describedBy }) => (
            <NumberInput
              decimals
              id={id}
              aria-describedby={describedBy}
              placeholder={listed === null || listed === undefined ? '0' : String(listed)}
              value={choice.percent}
              onValue={(percent) => setChoice({ percent })}
            />
          )}
        </Field>
      </div>

      {working && working.markupPercent > 0 && (
        <div>
          <p className="mb-1.5 text-sm font-medium">
            Where is this fare from? <span className="font-normal text-muted">{working.airline} has a {working.markupPercent}% markup on the GoZayaan website and Pro.</span>
          </p>
          <Segmented<FareSource | ''>
            label="Where this fare is from"
            value={choice.source ?? ''}
            options={(Object.keys(SOURCE_LABELS) as FareSource[]).map((source) => ({ value: source, label: SOURCE_LABELS[source] }))}
            onChange={(source) => setChoice({ source: source || null })}
          />
        </div>
      )}

      {!working && <p className="text-sm text-muted">Type the base fare and the tax to see the margin.</p>}
      {working && (
        <dl className="grid grid-cols-[auto_1fr] items-baseline gap-x-4 gap-y-0.5 text-sm tabular-nums">
          {working.airlineBase !== (farePrices(fare, paying).totals?.base ?? 0) && (
            <><dt className="text-muted">Airline base fare</dt><dd>{money(working.airlineBase)} <span className="text-muted">without the {working.markupPercent}% markup</span></dd></>
          )}
          <dt className="text-muted">Commission</dt><dd>{money(working.commission)} <span className="text-muted">at {working.commissionPercent}%</span></dd>
          <dt className="text-muted">AIT</dt><dd>{money(working.ait)} <span className="text-muted">at {AIT_PERCENT}%</span></dd>
          <dt className="text-muted">Supplier payable</dt><dd className="font-medium">{money(working.supplierPayable)}</dd>
          <dt className="text-muted">Quoted price</dt><dd className="font-medium">{money(working.quoted)}</dd>
        </dl>
      )}
      {working && (working.needsSource
        ? <p className="rounded-control bg-caution-soft px-3 py-2 text-sm font-medium text-caution">Choose where the fare is from to see the margin.</p>
        : (
          <p className={`flex items-baseline justify-between gap-3 rounded-control px-3 py-2 font-semibold tabular-nums ${good ? 'bg-good-soft text-good' : 'bg-danger-soft text-danger'}`}>
            <span>Margin</span>
            <span className="text-lg">{working.margin > 0 ? '+' : ''}{money(working.margin)}</span>
          </p>
        ))}
      {working?.notes.map((note) => <p key={note} className="text-[13px] text-caution">{note}</p>)}
      {choice.airline !== null || choice.direction !== null || choice.percent !== null || choice.source !== null ? (
        <Button size="sm" tone="quiet" onClick={() => change({ commission: { airline: null, direction: null, percent: null, source: null } })}>
          Work it out again from the flights and the list
        </Button>
      ) : null}
    </section>
  );
}

/** Base fare and tax in, both prices out. */
export function WorkOut({ fare }: { fare: FareOption }) {
  const { quotation } = useApp();
  const change = useBreakdownChange(fare);
  const breakdown = fare.breakdown!;
  const paying = farePayingCount(quotation.passengers);
  const prices = farePrices(fare, paying);
  const money = (amount: number) => formatMoney(amount, fare.currency);
  const each = (amount: number | null) => (paying > 1 && amount !== null ? `${money(amount)} per passenger` : '');
  const discount = breakdown.discountPercent;
  const perPassenger = breakdown.amountsAre === 'each';

  return (
    <div className="space-y-4">
      <Segmented<'total' | 'each'>
        label="Base fare and tax are"
        value={breakdown.amountsAre}
        options={[{ value: 'total', label: 'Total for everyone' }, { value: 'each', label: 'Per passenger' }]}
        onChange={(amountsAre) => change({ amountsAre })}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <AmountSum label="Base fare" value={breakdown.baseFare} onValue={(baseFare) => change({ baseFare })} each={perPassenger} paying={paying} currency={fare.currency} placeholder={perPassenger ? '21,679' : '43,358'} />
        <AmountSum label="Tax" value={breakdown.tax} onValue={(tax) => change({ tax })} each={perPassenger} paying={paying} currency={fare.currency} placeholder={perPassenger ? '50,078' : '100,156'} />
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
        {prices.regular !== null && prices.discounted !== null ? (
          <dl className="grid grid-cols-[auto_1fr] items-baseline gap-x-4 gap-y-1">
            <dt className="text-muted">Before discount</dt>
            <dd className="tabular-nums"><strong>{money(prices.regular)}</strong> <span className="text-sm text-muted">{each(prices.regularEach)}</span></dd>
            <dt className="text-muted">After discount</dt>
            <dd className="tabular-nums"><strong>{money(prices.discounted)}</strong> <span className="text-sm text-muted">{each(prices.discountedEach)}</span></dd>
          </dl>
        ) : (
          <p className="text-sm text-muted">
            {perPassenger && paying < 1 ? 'Add passengers to work out the prices.' : 'Type the base fare and the tax to see both prices.'}
          </p>
        )}
        {prices.discounted !== null && paying > 1 && (
          <p className="mt-1 text-[13px] text-muted">Prices are rounded per passenger. The total after discount is that price x {paying}.</p>
        )}
      </div>

      <details className="text-sm">
        <summary className="cursor-pointer font-medium text-brand-700">Card machine charge</summary>
        <div className="mt-3 max-w-56">
          <Field label="Card machine charge %" hint="Added to the price after discount. Leave empty if none.">
            {({ id, describedBy }) => (
              <NumberInput decimals id={id} aria-describedby={describedBy} placeholder="0" value={breakdown.posChargePercent} onValue={(posChargePercent) => change({ posChargePercent })} />
            )}
          </Field>
        </div>
      </details>

      <MarginBox fare={fare} />
    </div>
  );
}
