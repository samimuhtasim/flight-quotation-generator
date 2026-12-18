import { ScanText } from 'lucide-react';
import { useMemo } from 'react';
import { listCorrections } from '../../ocr/applyReview';
import { useApp } from '../../state/AppState';
import { CATEGORY_LABELS } from '../../types/ocr';

/** "2 screenshots and 1 pasted text". Pasted text is named that way when it is added. */
function sources(names: string[]): string {
  const texts = names.filter((name) => name.startsWith('Pasted text')).length;
  const shots = names.length - texts;
  return [
    shots > 0 && `${shots} ${shots === 1 ? 'screenshot' : 'screenshots'}`,
    texts > 0 && `${texts} pasted ${texts === 1 ? 'text' : 'texts'}`,
  ].filter(Boolean).join(' and ');
}

/** Shown on the form after a scan: where the details came from and what changed since. */
export function ScanSummary() {
  const { ocr, quotation } = useApp();
  const corrections = useMemo(() => (ocr ? listCorrections(ocr.populated, quotation) : []), [ocr, quotation]);
  if (!ocr) return null;
  return (
    <details className="rounded-card border border-line bg-surface px-4 py-3 sm:px-5">
      <summary className="text-sm">
        <ScanText aria-hidden className="mr-2 inline size-4 align-[-3px] text-brand-600" />
        Filled in from {sources(ocr.images.map((image) => image.name))}.{' '}
        {corrections.length === 0 ? 'No changes since.' : `${corrections.length} ${corrections.length === 1 ? 'value' : 'values'} changed by hand since.`}
      </summary>
      <div className="mt-3 grid gap-4 text-sm md:grid-cols-2">
        <div className="min-w-0">
          <h3 className="mb-1 font-semibold">Changed by hand</h3>
          {corrections.length === 0 && <p className="text-muted">Nothing yet.</p>}
          <ul className="space-y-1">
            {corrections.map((item) => (
              <li key={`${item.label}-${item.scanned}`}><span className="font-medium">{item.label}:</span> {item.scanned} to {item.corrected}</li>
            ))}
          </ul>
        </div>
        <div className="min-w-0">
          <h3 className="mb-1 font-semibold">What was read</h3>
          <ul className="space-y-1">
            {ocr.images.map((image) => (
              <li key={image.id}>
                <details>
                  <summary className="truncate">{image.name}, {CATEGORY_LABELS[image.category] ?? 'Other'}</summary>
                  <pre className="my-1 max-h-48 overflow-auto rounded-md bg-sunken p-2 text-xs">{image.text}</pre>
                </details>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </details>
  );
}
