import { Check, CircleAlert, CircleCheck, PencilLine, TriangleAlert } from 'lucide-react';
import { useMemo, useState } from 'react';
import { formatQuotation } from '../../lib/quotationFormatter';
import { useApp } from '../../state/AppState';
import { patch } from '../../state/quotationActions';
import type { BoldStyle, ValidationIssue } from '../../types/quotation';
import { Button, Notice, Segmented } from '../ui/controls';
import { BoldStyleControl } from './BoldStyleControl';
import { ExportManager } from './ExportManager';

/** Draws the quotation the way it reads once the bold markers are applied. */
function FormattedQuotation({ text, marker = '**' }: { text: string; marker?: string }) {
  return (
    <div className="space-y-3">
      {text.split(/\n\s*\n/).map((block, index) => (
        <div key={index}>
          {block.split('\n').map((line, at) => {
            const bullet = line.startsWith('* ');
            const parts = marker ? (bullet ? line.slice(2) : line).split(marker) : [bullet ? line.slice(2) : line];
            return (
              <p key={at} className={bullet ? 'flex gap-2' : ''}>
                {bullet && <span aria-hidden>•</span>}
                <span>{parts.map((part, position) => (position % 2 === 1 ? <strong key={position}>{part}</strong> : part))}</span>
              </p>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function goTo(issue: ValidationIssue) {
  const target = (issue.segmentId && document.getElementById(`segment-${issue.segmentId}`))
    || document.getElementById(`section-${issue.section}`);
  target?.scrollIntoView({ block: 'start' });
  target?.querySelector<HTMLElement>('input:not([type="radio"]), select, textarea')?.focus({ preventScroll: true });
}

function Checks({ issues }: { issues: ValidationIssue[] }) {
  const ordered = [...issues].sort((a, b) => Number(b.severity === 'error') - Number(a.severity === 'error'));
  if (ordered.length === 0) {
    return <p className="flex items-center gap-2 text-sm font-medium text-good"><CircleCheck aria-hidden className="size-4 shrink-0" />Nothing left to check</p>;
  }
  return (
    <details open={ordered.length <= 4 || ordered[0].severity === 'error'}>
      <summary className="text-sm font-medium">{ordered.length} {ordered.length === 1 ? 'thing' : 'things'} to check</summary>
      <ul className="mt-1.5 max-h-44 space-y-0.5 overflow-y-auto">
        {ordered.map((issue) => {
          const Icon = issue.severity === 'error' ? CircleAlert : TriangleAlert;
          return (
            <li key={issue.id}>
              <button
                type="button"
                className="flex w-full items-start gap-2 rounded-md px-1.5 py-1 text-left text-sm hover:bg-sunken"
                onClick={() => goTo(issue)}
              >
                <Icon aria-label={issue.severity === 'error' ? 'Problem' : 'Reminder'} className={`mt-0.5 size-4 shrink-0 ${issue.severity === 'error' ? 'text-danger' : 'text-caution'}`} />
                <span>{issue.message}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </details>
  );
}

const MARKERS: Record<BoldStyle, string> = { markdown: '**', whatsapp: '*', none: '' };

/** The text box for changing the final wording by hand. */
function TextEditor({ initial, onSave, onCancel }: { initial: string; onSave: (text: string) => void; onCancel: () => void }) {
  const [text, setText] = useState(initial);
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <label htmlFor="quotation-text" className="text-sm text-muted">Change anything. The copy button then uses your text.</label>
      <textarea
        id="quotation-text"
        // The text area is the reason this view exists, so it takes the focus.
        autoFocus
        className="field min-h-80 flex-1 font-sans text-[15px] leading-relaxed [field-sizing:fixed]"
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <div className="flex flex-wrap gap-2">
        <Button tone="primary" icon={Check} onClick={() => onSave(text)}>Save Text</Button>
        <Button onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  );
}

export function QuotationPreview() {
  const { quotation, output, generated, issues, isEmpty, settings, update, notify } = useApp();
  const [view, setView] = useState<'formatted' | 'text'>('formatted');
  const [editing, setEditing] = useState(false);
  const marked = useMemo(() => formatQuotation(quotation, 'markdown'), [quotation]);
  const custom = quotation.customText;
  const stale = custom !== null && custom.madeFrom !== generated;
  const save = (text: string) => {
    setEditing(false);
    // Saving the text unchanged is the same as not editing it.
    update(patch({ customText: text.trim() === generated.trim() ? null : { text, madeFrom: generated } }));
  };
  const undo = () => {
    update(patch({ customText: null }));
    notify('info', 'Back to the text made from the form.');
  };

  return (
    <section id="preview" aria-label="Quotation preview" className="flex min-h-0 scroll-mt-[4.5rem] flex-col rounded-card border border-line bg-surface lg:max-h-[calc(100dvh-5.5rem)]">
      <header className="flex flex-wrap items-center justify-between gap-2 px-4 pb-3 pt-3.5">
        <h2 className="text-[17px] font-semibold">Quotation</h2>
        {!editing && (
          <div className="flex flex-wrap items-center gap-1.5">
            <Segmented
              label="Preview"
              value={view}
              options={[{ value: 'formatted', label: 'Preview' }, { value: 'text', label: 'Text to copy' }]}
              onChange={setView}
            />
            <Button size="sm" icon={PencilLine} disabled={isEmpty} onClick={() => setEditing(true)}>Edit Text</Button>
          </div>
        )}
      </header>
      {!editing && custom && (
        <div className="space-y-2 px-4 pb-3">
          <Notice tone={stale ? 'caution' : 'info'} className="flex flex-wrap items-center justify-between gap-2">
            <span>{stale ? 'The form changed after you edited the text. Those changes are not in your text.' : 'You changed this text by hand. Copy uses your version.'}</span>
            <span className="flex flex-wrap gap-1">
              {stale && <Button size="sm" tone="primary" onClick={undo}>Use the New Text</Button>}
              {!stale && <Button size="sm" tone="quiet" onClick={undo}>Undo My Changes</Button>}
            </span>
          </Notice>
        </div>
      )}
      <div className="flex min-h-40 flex-1 flex-col overflow-y-auto border-y border-line bg-sunken px-4 py-4 [overflow-wrap:anywhere]">
        {editing && <TextEditor initial={output} onSave={save} onCancel={() => setEditing(false)} />}
        {!editing && isEmpty && <p className="text-muted">Your quotation appears here as you fill in the form.</p>}
        {!editing && !isEmpty && view === 'formatted' && (custom
          ? <FormattedQuotation text={custom.text} marker={MARKERS[settings.boldStyle]} />
          : <FormattedQuotation text={marked} />)}
        {!editing && !isEmpty && view === 'text' && <pre className="whitespace-pre-wrap font-sans">{output}</pre>}
      </div>
      <div className="space-y-3 px-4 py-3.5">
        {!isEmpty && <Checks issues={issues} />}
        {view === 'text' && <BoldStyleControl />}
        <ExportManager />
      </div>
    </section>
  );
}
