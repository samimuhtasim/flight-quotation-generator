import { ArrowDownToDot, CircleAlert, ListChecks } from 'lucide-react';
import { useMemo, useState } from 'react';
import { conditionDefinition } from '../../lib/conditions';
import { CURRENCIES } from '../../lib/currencyFormatter';
import { createQuotation } from '../../lib/quotationFactory';
import { applyReview, existingFlights, findOverwrites, SCALAR_FORM } from '../../ocr/applyReview';
import { countFields, findBlockers, setScalar, updateCondition } from '../../ocr/reviewModel';
import { useApp } from '../../state/AppState';
import type { ReviewModel, ScalarKey } from '../../types/ocr';
import { CABIN_CLASSES } from '../../types/quotation';
import { Button, Checkbox, Notice, Section } from '../ui/controls';
import { ExistingFormChoices, NO_CHOICES, openQuestions } from './ExistingFormChoices';
import { ConfidenceBadge, ReviewFieldControl, SourceContext, type ActiveSource, type FieldKind } from './ReviewFieldControl';
import { ReviewFlights } from './ReviewFlights';
import { SourceViewer } from './SourceViewer';
import type { Scan } from './useScan';

const options = (values: readonly string[]) => values.map((value) => ({ value, label: value }));
const yesNo = { options: [{ value: true, label: 'Yes' }, { value: false, label: 'No' }] };

type Change = (change: (model: ReviewModel) => ReviewModel) => void;

/** Moves to the first field that still needs a look. Accepting it takes it off the list. */
function goToNextFlagged() {
  const field = document.querySelector<HTMLElement>('[data-confidence="review"] :is(input, select, button)');
  field?.scrollIntoView({ block: 'center' });
  field?.focus({ preventScroll: true });
}

function ScalarFields({ keys, model, change, kind }: { keys: ScalarKey[]; model: ReviewModel; change: Change; kind: (key: ScalarKey) => FieldKind }) {
  return keys.map((key) => (
    <ReviewFieldControl
      key={key}
      fieldId={`review-${key}`}
      label={SCALAR_FORM[key].label.replace(/^(Departure|Return) (cabin|checked) /, (_, __, bag: string) => `${bag === 'cabin' ? 'Cabin' : 'Checked'} `)}
      field={model.scalars[key]}
      kind={kind(key)}
      onValue={(value) => change((current) => setScalar(current, key, value))}
    />
  ));
}

export function OCRReview({ scan, model, onBack, onDone }: { scan: Scan; model: ReviewModel; onBack: () => void; onDone: () => void }) {
  const { quotation, settings, isEmpty, populateFromScan } = useApp();
  const [active, setActive] = useState<ActiveSource | null>(null);
  const [choices, setChoices] = useState(NO_CHOICES);
  const context = useMemo(() => ({ active, show: setActive }), [active]);
  const change: Change = (update) => scan.setReview((current) => (current ? update(current) : current));

  const twoWay = model.segments.some((segment) => segment.direction === 'return');
  const blockers = [...findBlockers(model), ...(isEmpty ? [] : openQuestions(quotation, model, choices))];

  const confirm = () => {
    if (isEmpty || choices.mode === 'new') {
      const next = applyReview(isEmpty ? quotation : createQuotation(settings), model, { flights: 'replace', keep: new Set() });
      populateFromScan(next, scan.toRecord(model), true);
    } else {
      const keep = new Set(findOverwrites(quotation, model).filter((item) => choices.values[item.key] !== 'scan').map((item) => item.key));
      // Without a choice there was nothing to ask: the form has no flights, or the same ones.
      const flights = choices.flights ?? (existingFlights(quotation).length > 0 ? 'keep' : 'replace');
      populateFromScan(applyReview(quotation, model, { flights, keep }), scan.toRecord(model), false);
    }
    onDone();
  };

  return (
    <SourceContext.Provider value={context}>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_24rem] xl:grid-cols-[minmax(0,1fr)_28rem]">
        <div className="min-w-0 space-y-5">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
            {(['high', 'review', 'missing'] as const).map((confidence) => (
              <span key={confidence} className="flex items-center gap-1.5"><ConfidenceBadge confidence={confidence} /> {countFields(model, confidence)}</span>
            ))}
            {countFields(model, 'review') > 0 && <Button size="sm" icon={ArrowDownToDot} onClick={goToNextFlagged}>Go to next flagged</Button>}
          </div>
          {model.notes.map((note) => <Notice key={note} tone="caution">{note}</Notice>)}

          <ReviewFlights model={model} change={change} />

          <Section id="review-passengers" title="Passenger Information">
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              <ScalarFields keys={['adults', 'children', 'infants', 'cabinClass']} model={model} change={change} kind={(key) => (key === 'cabinClass' ? { options: options(CABIN_CLASSES) } : 'number')} />
            </div>
          </Section>

          <Section id="review-baggage" title="Baggage Information" hint="Pieces and weight are kept apart. With both, the weight is for each piece.">
            <div className="space-y-5">
              {(twoWay ? ['departure', 'return'] as const : ['departure'] as const).map((direction) => (
                <fieldset key={direction} className="min-w-0">
                  <legend className="mb-2 text-sm font-semibold">{twoWay ? (direction === 'departure' ? 'Departure Flight' : 'Return Flight') : 'Allowance'}</legend>
                  <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                    <ScalarFields
                      keys={[`${direction}CabinPieces`, `${direction}CabinWeight`, `${direction}CheckedPieces`, `${direction}CheckedWeight`]}
                      model={model}
                      change={change}
                      kind={() => 'number'}
                    />
                  </div>
                </fieldset>
              ))}
              <div className="max-w-64"><ScalarFields keys={['baggagePerPassenger']} model={model} change={change} kind={() => yesNo} /></div>
            </div>
          </Section>

          <Section id="review-fare" title="Fare Information">
            <div className="grid gap-4 sm:grid-cols-2">
              <ScalarFields keys={['regularTotal', 'discountedTotal', 'regularPerPassenger', 'discountedPerPassenger']} model={model} change={change} kind={() => 'amount'} />
              <ScalarFields keys={['currency']} model={model} change={change} kind={() => ({ options: options(CURRENCIES) })} />
            </div>
          </Section>

          <Section id="review-conditions" title="Additional Conditions">
            {model.conditions.length === 0 && <p className="text-muted">No conditions were found.</p>}
            <ul className="space-y-4">
              {model.conditions.map((condition) => {
                const label = condition.conditionId === 'custom' ? 'Note' : conditionDefinition(condition.conditionId).label;
                return (
                  <li key={condition.id}>
                    <div className="flex items-start justify-between gap-3">
                      <Checkbox checked={condition.include} onChange={(include) => change((current) => updateCondition(current, condition.id, { include }))}>{label}</Checkbox>
                      <ConfidenceBadge confidence={condition.confidence} />
                    </div>
                    <textarea
                      rows={condition.text.length > 90 ? 2 : 1}
                      aria-label={`Text for ${label}`}
                      className="field mt-1.5"
                      disabled={!condition.include}
                      value={condition.text}
                      onFocus={() => setActive({ fieldId: condition.id, label, source: condition.source })}
                      onChange={(event) => change((current) => updateCondition(current, condition.id, { text: event.target.value }))}
                    />
                    <p className="mt-1 text-[13px] text-muted [overflow-wrap:anywhere]">
                      Read from{' '}
                      <button type="button" className="font-medium text-brand-700 underline underline-offset-2" onClick={() => setActive({ fieldId: condition.id, label, source: condition.source })}>
                        {condition.source.imageName}
                      </button>: "{condition.source.text}"
                    </p>
                  </li>
                );
              })}
            </ul>
          </Section>

          {!isEmpty && <ExistingFormChoices quotation={quotation} model={model} choices={choices} onChange={setChoices} />}
        </div>

        <aside className="space-y-4 lg:sticky lg:top-[4.5rem]">
          <SourceViewer scan={scan} />
          <div className="rounded-card border border-line bg-surface p-4">
            {blockers.length > 0 && (
              <div className="mb-3 text-sm">
                <p className="mb-1 flex items-center gap-2 font-semibold text-caution"><CircleAlert aria-hidden className="size-4" />Before you continue</p>
                <ul className="list-disc space-y-0.5 pl-6">{blockers.map((blocker) => <li key={blocker}>{blocker}</li>)}</ul>
              </div>
            )}
            <div className="flex flex-col gap-2">
              <Button tone="primary" icon={ListChecks} disabled={blockers.length > 0} onClick={confirm}>Confirm and Populate Quotation</Button>
              <Button onClick={onBack}>Back to Screenshots</Button>
            </div>
          </div>
        </aside>
      </div>
    </SourceContext.Provider>
  );
}
