/** Decides what happens to details already on the form before a scan is applied. */
import { existingFlights, findOverwrites, flightsMatch, type FlightChoice, type Overwrite } from '../../ocr/applyReview';
import { formatAmount } from '../../lib/currencyFormatter';
import type { ReviewModel, ScalarKey } from '../../types/ocr';
import type { Quotation } from '../../types/quotation';
import { Button, Section, Segmented } from '../ui/controls';

export interface FormChoices {
  /** Start a new quotation, or change the one that is open. Null until chosen. */
  mode: 'new' | 'update' | null;
  flights: FlightChoice | null;
  values: Partial<Record<ScalarKey, 'form' | 'scan'>>;
}

export const NO_CHOICES: FormChoices = { mode: null, flights: null, values: {} };

const asksAboutFlights = (quotation: Quotation, model: ReviewModel) =>
  model.segments.length > 0 && existingFlights(quotation).length > 0 && !flightsMatch(quotation, model);

/** Questions still open, in words for the list beside the confirm button. */
export function openQuestions(quotation: Quotation, model: ReviewModel, choices: FormChoices): string[] {
  if (choices.mode === null) return ['Choose whether to start a new quotation or update the open one.'];
  if (choices.mode === 'new') return [];
  const undecided = findOverwrites(quotation, model).filter((item) => !choices.values[item.key]).length;
  return [
    asksAboutFlights(quotation, model) && choices.flights === null && 'Choose what to do with the flights already on the form.',
    undecided > 0 && `Choose which value to keep for ${undecided} ${undecided === 1 ? 'detail' : 'details'}.`,
  ].filter(Boolean) as string[];
}

const show = (value: Overwrite['current']) =>
  (typeof value === 'number' ? formatAmount(value) : value === true ? 'Yes' : value === false ? 'No' : value);

export function ExistingFormChoices({ quotation, model, choices, onChange }: {
  quotation: Quotation; model: ReviewModel; choices: FormChoices; onChange: (choices: FormChoices) => void;
}) {
  const overwrites = findOverwrites(quotation, model);
  const keepAll = (side: 'form' | 'scan') => onChange({ ...choices, values: Object.fromEntries(overwrites.map((item) => [item.key, side])) });
  return (
    <Section id="review-existing" title="The form already has a quotation" hint="Nothing on it changes until you choose.">
      <div className="space-y-5">
        <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Where the scanned details go">
          {([
            ['new', 'Start a new quotation', 'Uses only the screenshots. A saved draft stays as it is.'],
            ['update', 'Update the open quotation', 'Adds the scanned details to what is on the form.'],
          ] as const).map(([mode, title, detail]) => (
            <label
              key={mode}
              className={`flex cursor-pointer gap-3 rounded-xl border p-3 ${choices.mode === mode ? 'border-brand-600 bg-brand-50' : 'border-line-strong hover:border-muted'}`}
            >
              <input type="radio" name="scan-mode" className="mt-1 size-4 accent-brand-600" checked={choices.mode === mode} onChange={() => onChange({ ...choices, mode })} />
              <span>
                <span className="block font-medium">{title}</span>
                <span className="block text-sm text-muted">{detail}</span>
              </span>
            </label>
          ))}
        </div>

        {choices.mode === 'update' && asksAboutFlights(quotation, model) && (
          <fieldset>
            <legend className="mb-1.5 font-semibold">Flights already on the form: {existingFlights(quotation).length}</legend>
            <div className="flex flex-wrap gap-2">
              {([
                ['replace', 'Replace with scanned flights'], ['append', 'Add scanned flights after them'], ['keep', 'Keep mine, skip scanned flights'],
              ] as const).map(([flights, label]) => (
                <Button key={flights} size="sm" aria-pressed={choices.flights === flights} tone={choices.flights === flights ? 'primary' : 'secondary'} onClick={() => onChange({ ...choices, flights })}>
                  {label}
                </Button>
              ))}
            </div>
          </fieldset>
        )}

        {choices.mode === 'update' && overwrites.length > 0 && (
          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold">Details that differ from the form</h3>
              <div className="flex gap-1">
                <Button size="sm" tone="quiet" onClick={() => keepAll('form')}>Keep all mine</Button>
                <Button size="sm" tone="quiet" onClick={() => keepAll('scan')}>Use all scanned</Button>
              </div>
            </div>
            <ul className="divide-y divide-line">
              {overwrites.map((item) => (
                <li key={item.key} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className="text-sm">{item.label}</span>
                  <Segmented<'form' | 'scan' | 'none'>
                    label={item.label}
                    value={choices.values[item.key] ?? 'none'}
                    options={[{ value: 'form', label: `Keep ${show(item.current)}` }, { value: 'scan', label: `Use ${show(item.scanned)}` }]}
                    onChange={(side) => side !== 'none' && onChange({ ...choices, values: { ...choices.values, [item.key]: side } })}
                  />
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </Section>
  );
}
