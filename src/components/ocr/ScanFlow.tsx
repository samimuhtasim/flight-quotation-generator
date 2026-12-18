import { ArrowLeft } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '../ui/controls';
import { OCRReview } from './OCRReview';
import { OCRUploader } from './OCRUploader';
import type { Scan } from './useScan';

/** Two steps: collect the screenshots, then check what was read. */
export function ScanFlow({ scan, onClose }: { scan: Scan; onClose: () => void }) {
  const [step, setStep] = useState<'screenshots' | 'details'>('screenshots');
  const checking = step === 'details' && scan.review !== null;
  useEffect(() => {
    // Braces matter: newer browsers return a promise here, which React would treat as a cleanup.
    window.scrollTo(0, 0);
  }, [checking]);

  return (
    <div className="mx-auto max-w-[88rem] px-4 py-5 sm:px-6">
      <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button size="sm" icon={ArrowLeft} disabled={scan.progress !== null} onClick={onClose}>Back to the form</Button>
        <h1 className="text-xl font-semibold">{checking ? 'Check the details' : 'Add the itinerary'}</h1>
        <p className="text-sm text-muted">{checking ? 'Step 2 of 2. Nothing reaches the form until you confirm.' : 'Step 1 of 2. Add screenshots, or paste text, for this quotation.'}</p>
      </div>
      {checking ? (
        <OCRReview
          scan={scan}
          model={scan.review!}
          onBack={() => setStep('screenshots')}
          onDone={() => {
            scan.reset();
            onClose();
          }}
        />
      ) : (
        <OCRUploader scan={scan} onRead={async () => { if (await scan.readImages()) setStep('details'); }} />
      )}
    </div>
  );
}
