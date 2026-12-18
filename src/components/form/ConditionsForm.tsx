import { Plus, Trash2 } from 'lucide-react';
import { conditionDefinition } from '../../lib/conditions';
import { createId } from '../../lib/quotationFactory';
import { useApp } from '../../state/AppState';
import { patch, setConditionText, toggleCondition } from '../../state/quotationActions';
import type { OutputOptions } from '../../types/quotation';
import { Button, Checkbox, IconButton, Section } from '../ui/controls';

export function ConditionsForm() {
  const { quotation, update } = useApp();
  const { conditions, customNotes } = quotation;
  return (
    <Section id="conditions" title="Conditions" hint="Only the ones you select are printed.">
      <ul className="grid gap-x-5 gap-y-3 sm:grid-cols-2">
        {conditions.map((condition) => {
          const { label, placeholder } = conditionDefinition(condition.id);
          return (
            <li key={condition.id} className={condition.enabled ? 'sm:col-span-2' : ''}>
              <Checkbox checked={condition.enabled} onChange={(enabled) => update(toggleCondition(condition.id, enabled))}>{label}</Checkbox>
              {condition.enabled && (
                <textarea
                  rows={condition.text.length > 80 ? 2 : 1}
                  aria-label={`Text for ${label}`}
                  className="field mt-1.5"
                  placeholder={placeholder}
                  value={condition.text}
                  onChange={(event) => update(setConditionText(condition.id, event.target.value))}
                />
              )}
            </li>
          );
        })}
      </ul>

      <h3 className="mb-2 mt-5 font-semibold">Your own notes</h3>
      {customNotes.length > 0 && (
        <ul className="mb-3 space-y-2">
          {customNotes.map((note, index) => (
            <li key={note.id} className="flex items-start gap-2">
              <textarea
                rows={1}
                aria-label={`Note ${index + 1}`}
                className="field"
                placeholder="Passport must be valid for 6 months."
                value={note.text}
                onChange={(event) => update(patch({
                  customNotes: customNotes.map((item) => (item.id === note.id ? { ...item, text: event.target.value } : item)),
                }))}
              />
              <IconButton
                danger
                className="mt-1"
                icon={Trash2}
                label={`Delete note ${index + 1}`}
                onClick={() => update(patch({ customNotes: customNotes.filter((item) => item.id !== note.id) }))}
              />
            </li>
          ))}
        </ul>
      )}
      <Button icon={Plus} onClick={() => update(patch({ customNotes: [...customNotes, { id: createId('note'), text: '' }] }))}>Add Note</Button>
    </Section>
  );
}

const OUTPUT_LABELS: [keyof OutputOptions, string][] = [
  ['showFlightNumbers', 'Flight numbers'],
  ['showTerminals', 'Terminals'],
  ['showYear', 'Year in dates'],
  ['checkedBaggageFirst', 'Checked baggage before cabin baggage'],
];

/** Details the standard format leaves out. */
export function OutputOptionsForm() {
  const { quotation, update } = useApp();
  return (
    <Section id="output" title="Extra details to print" hint="The standard quotation leaves these out.">
      <div className="grid gap-3 sm:grid-cols-2">
        {OUTPUT_LABELS.map(([key, label]) => (
          <Checkbox key={key} checked={quotation.output[key]} onChange={(on) => update(patch({ output: { ...quotation.output, [key]: on } }))}>{label}</Checkbox>
        ))}
      </div>
    </Section>
  );
}
