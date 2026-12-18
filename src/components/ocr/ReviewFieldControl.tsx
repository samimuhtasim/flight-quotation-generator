import { Check, CircleDashed, TriangleAlert } from 'lucide-react';
import { createContext, useContext } from 'react';
import { formatAmount } from '../../lib/currencyFormatter';
import { formatQuotationDate } from '../../lib/dateFormatter';
import { formatTime12 } from '../../lib/timeFormatter';
import { hasYear } from '../../ocr/tokens';
import type { Confidence, FieldSource, ReviewField } from '../../types/ocr';
import { AmountInput, Button, NumberInput, TextInput, TimeInput } from '../ui/controls';

/** Which piece of a screenshot is being looked at. Shared by every field on the screen. */
export interface ActiveSource {
  fieldId: string;
  label: string;
  source: FieldSource;
}
export const SourceContext = createContext<{ active: ActiveSource | null; show: (next: ActiveSource) => void }>({ active: null, show: () => undefined });

const BADGES: Record<Confidence, { text: string; icon: typeof Check; style: string }> = {
  high: { text: 'Looks right', icon: Check, style: 'text-good' },
  review: { text: 'Please check', icon: TriangleAlert, style: 'text-caution' },
  missing: { text: 'Not found', icon: CircleDashed, style: 'text-muted' },
};

/** Only "Please check" is spelled out. A value that looks right gets a tick, and an empty one nothing. */
export function ConfidenceBadge({ confidence, compact }: { confidence: Confidence; compact?: boolean }) {
  const { text, icon: Icon, style } = BADGES[confidence];
  if (confidence === 'missing' && compact !== false) return null;
  const quiet = compact ?? confidence !== 'review';
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 text-xs font-medium ${style}`} title={text}>
      <Icon aria-hidden className="size-3.5" />
      <span className={quiet ? 'sr-only' : ''}>{text}</span>
    </span>
  );
}

/** "20th December" for a date that still has no year. */
const partialDate = (value: string) => formatQuotationDate(`2000${value.slice(1)}`);

type Value = string | number | boolean;
export type FieldKind = 'text' | 'code' | 'date' | 'time' | 'number' | 'amount' | { options: { value: Value; label: string }[] };

function showValue(value: Value, kind: FieldKind): string {
  if (typeof kind === 'object') return kind.options.find((option) => option.value === value)?.label ?? String(value);
  if (kind === 'date') return hasYear(String(value)) ? formatQuotationDate(String(value), true) : partialDate(String(value));
  if (kind === 'time') return formatTime12(String(value));
  if (kind === 'amount' && typeof value === 'number') return formatAmount(value);
  return String(value);
}

interface FieldProps<T extends Value> {
  /** Unique on the screen. Links the field to its place on the screenshot. */
  fieldId: string;
  label: string;
  field: ReviewField<T>;
  kind: FieldKind;
  onValue: (value: T | null) => void;
}

/** The label, confidence mark and editable value. */
export function FieldInput<T extends Value>({ fieldId, label, field, kind, onValue, compact, className = '' }: FieldProps<T> & { compact?: boolean; className?: string }) {
  const { show } = useContext(SourceContext);
  const { value, source, conflict } = field;
  const confidence = conflict ? 'review' : field.confidence;
  const set = (next: Value | null) => onValue(next as T | null);
  const look = () => { if (source?.imageId) show({ fieldId, label, source }); };
  const text = value === null ? '' : String(value);
  const shared = { id: fieldId, onFocus: look, 'aria-describedby': `${fieldId}-about` };

  let control;
  if (kind === 'date' && text !== '' && !hasYear(text)) {
    control = <button type="button" {...shared} onClick={look} className="field truncate px-2 text-left">{partialDate(text)}</button>;
  } else if (typeof kind === 'object') {
    control = (
      <select
        {...shared}
        className="field"
        value={text}
        onChange={(event) => set(kind.options.find((option) => String(option.value) === event.target.value)?.value ?? null)}
      >
        <option value="">Not set</option>
        {kind.options.map((option) => <option key={String(option.value)} value={String(option.value)}>{option.label}</option>)}
      </select>
    );
  } else if (kind === 'date') {
    control = <input type="date" max="2099-12-31" {...shared} className="field px-2" value={text} onChange={(event) => set(event.target.value || null)} />;
  } else if (kind === 'time') {
    // No example time here. It would look like something that was read.
    control = <TimeInput {...shared} placeholder="" value={text} onValue={(next) => set(next || null)} />;
  } else if (kind === 'number') {
    control = <NumberInput {...shared} decimals value={value as number | null} onValue={set} />;
  } else if (kind === 'amount') {
    control = <AmountInput {...shared} value={value as number | null} onValue={set} />;
  } else {
    control = (
      <TextInput
        {...shared}
        value={text}
        maxLength={kind === 'code' ? 3 : undefined}
        onValue={(next) => set((kind === 'code' ? next.toUpperCase().replace(/[^A-Z]/g, '') : next) || null)}
      />
    );
  }

  return (
    <div className={`min-w-0 ${className}`} data-confidence={confidence}>
      <div className="mb-1 flex items-center justify-between gap-1">
        <label htmlFor={fieldId} className="truncate text-[13px] font-medium text-muted">{label}</label>
        <ConfidenceBadge confidence={confidence} compact={compact} />
      </div>
      <div className={confidence === 'review' ? 'rounded-control ring-2 ring-caution-line' : ''}>{control}</div>
    </div>
  );
}

/** True when there is something to decide or explain about a field. */
export const needsAttention = (field: ReviewField<Value>): boolean =>
  field.confidence === 'review' || Boolean(field.conflict || field.suggestion || field.note);

/** Why a field is flagged, where it was read, and the ways to settle it. */
export function FieldDetails<T extends Value>({ fieldId, label, field, kind, onValue, named }: FieldProps<T> & { named?: boolean }) {
  const { active, show } = useContext(SourceContext);
  const { value, confidence, note, source, conflict, suggestion } = field;
  const set = (next: Value) => onValue(next as T);
  const canAccept = confidence === 'review' && !conflict && value !== null;
  const showsSource = source?.imageId && (active?.fieldId === fieldId || confidence === 'review');
  if (!note && !conflict && !suggestion && !canAccept && !showsSource) return null;
  return (
    <div id={`${fieldId}-about`} className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 text-[13px]">
      <div className="min-w-0 flex-1 basis-56 [overflow-wrap:anywhere]">
        {named && <strong>{label}{value !== null && !conflict ? `: ${showValue(value, kind)}` : ''}. </strong>}
        {note && <span className={confidence === 'review' ? 'text-caution' : 'text-muted'}>{note} </span>}
        {showsSource && (
          <span className="text-muted">
            Read from{' '}
            <button type="button" className="font-medium text-brand-700 underline underline-offset-2" onClick={() => show({ fieldId, label, source })}>{source.imageName}</button>
            : "{source.text}"
          </span>
        )}
      </div>
      {(conflict || suggestion || canAccept) && (
        <div className="flex max-w-full flex-wrap gap-1.5">
          {conflict?.map((candidate) => (
            <Button
              key={String(candidate.value)}
              size="sm"
              className="max-w-full"
              title={`From ${candidate.source.imageName}`}
              onClick={() => set(candidate.value)}
              onFocus={() => show({ fieldId, label, source: candidate.source })}
              onPointerEnter={() => show({ fieldId, label, source: candidate.source })}
            >
              <span className="truncate">Use {showValue(candidate.value, kind)} <span className="font-normal text-muted">from {candidate.source.imageName}</span></span>
            </Button>
          ))}
          {suggestion && <Button size="sm" onClick={() => set(suggestion.value)}>{suggestion.label}</Button>}
          {canAccept && <Button size="sm" icon={Check} aria-label={`${label} looks right`} onClick={() => set(value)}>Looks right</Button>}
        </div>
      )}
    </div>
  );
}

/** One value from the screenshots with its details underneath. */
export function ReviewFieldControl<T extends Value>(props: FieldProps<T>) {
  return (
    <div className="min-w-0">
      <FieldInput {...props} />
      <FieldDetails {...props} />
    </div>
  );
}
