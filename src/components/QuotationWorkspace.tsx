import { Copy, Eye, ScanText } from 'lucide-react';
import { useApp } from '../state/AppState';
import { useDraftActions } from './drafts/DraftActions';
import { ScanSummary } from './ocr/ScanSummary';
import { useCopyQuotation } from './preview/ExportManager';
import { QuotationPreview } from './preview/QuotationPreview';
import { QuotationForm } from './QuotationForm';
import { Button, Notice } from './ui/controls';

function StatusLine() {
  const { draftId, draftName, isDirty, isEmpty } = useApp();
  if (draftId === null) {
    return <p className="text-sm text-muted">{isEmpty ? 'Fill in the form, or start from screenshots.' : 'Not saved as a draft yet.'}</p>;
  }
  return (
    <p className="truncate text-sm text-muted">
      <span className="font-medium text-ink">{draftName}</span>{isDirty ? ', changes not saved' : ', saved'}
    </p>
  );
}

export function QuotationWorkspace({ onScan }: { onScan: () => void }) {
  const { isEmpty, recovery, restoreRecovery, discardRecovery } = useApp();
  const { loadSample } = useDraftActions();
  const copy = useCopyQuotation();
  return (
    <>
      <div className="mx-auto grid max-w-[88rem] items-start gap-5 px-4 py-5 pb-24 sm:px-6 lg:grid-cols-[minmax(0,1fr)_24rem] lg:pb-8 xl:grid-cols-[minmax(0,1fr)_28rem]">
        <div className="min-w-0 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-xl font-semibold">Flight quotation</h1>
              <StatusLine />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {isEmpty && <Button tone="quiet" onClick={() => void loadSample()}>Load Sample</Button>}
              <Button tone="primary" icon={ScanText} className="tracking-wide" onClick={onScan}>SCAN ITINERARY</Button>
            </div>
          </div>

          {recovery && isEmpty && (
            <Notice tone="info" className="flex flex-wrap items-center justify-between gap-2">
              <span>The last quotation you worked on here was not saved: <strong>{recovery.name}</strong></span>
              <span className="flex gap-1">
                <Button size="sm" tone="primary" onClick={restoreRecovery}>Restore it</Button>
                <Button size="sm" tone="quiet" onClick={discardRecovery}>Discard</Button>
              </span>
            </Notice>
          )}
          <ScanSummary />
          <QuotationForm />
        </div>
        <div className="min-w-0 lg:sticky lg:top-[4.5rem]">
          <QuotationPreview />
        </div>
      </div>

      {/* On small screens the preview sits below the form, so keep it one tap away. */}
      <div className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-2 gap-2 border-t border-line bg-surface px-4 py-2.5 lg:hidden">
        <Button icon={Eye} onClick={() => document.getElementById('preview')?.scrollIntoView({ block: 'start' })}>See Quotation</Button>
        <Button tone="primary" icon={Copy} disabled={isEmpty} onClick={() => void copy()}>Copy</Button>
      </div>
    </>
  );
}
