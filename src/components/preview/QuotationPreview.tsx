import { CircleAlert, CircleCheck, TriangleAlert } from 'lucide-react';
import { useMemo, useState } from 'react';
import { formatQuotation } from '../../lib/quotationFormatter';
import { useApp } from '../../state/AppState';
import type { ValidationIssue } from '../../types/quotation';
import { Segmented } from '../ui/controls';
import { BoldStyleControl } from './BoldStyleControl';
import { ExportManager } from './ExportManager';

/** Draws the quotation the way it reads once the bold markers are applied. */
function FormattedQuotation({ text }: { text: string }) {
  return (
    <div className="space-y-3">
      {text.split('\n\n').map((block, index) => (
        <div key={index}>
          {block.split('\n').map((line, at) => {
            const bullet = line.startsWith('* ');
            const parts = (bullet ? line.slice(2) : line).split('**');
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

export function QuotationPreview() {
  const { quotation, output, issues, isEmpty } = useApp();
  const [view, setView] = useState<'formatted' | 'text'>('formatted');
  const marked = useMemo(() => formatQuotation(quotation, 'markdown'), [quotation]);
  return (
    <section id="preview" aria-label="Quotation preview" className="flex min-h-0 scroll-mt-[4.5rem] flex-col rounded-card border border-line bg-surface lg:max-h-[calc(100dvh-5.5rem)]">
      <header className="flex flex-wrap items-center justify-between gap-2 px-4 pb-3 pt-3.5">
        <h2 className="text-[17px] font-semibold">Quotation</h2>
        <Segmented
          label="Preview"
          value={view}
          options={[{ value: 'formatted', label: 'Preview' }, { value: 'text', label: 'Text to copy' }]}
          onChange={setView}
        />
      </header>
      <div className="min-h-40 flex-1 overflow-y-auto border-y border-line bg-sunken px-4 py-4 [overflow-wrap:anywhere]">
        {isEmpty && <p className="text-muted">Your quotation appears here as you fill in the form.</p>}
        {!isEmpty && view === 'formatted' && <FormattedQuotation text={marked} />}
        {!isEmpty && view === 'text' && <pre className="whitespace-pre-wrap font-sans">{output}</pre>}
      </div>
      <div className="space-y-3 px-4 py-3.5">
        {!isEmpty && <Checks issues={issues} />}
        {view === 'text' && <BoldStyleControl />}
        <ExportManager />
      </div>
    </section>
  );
}
