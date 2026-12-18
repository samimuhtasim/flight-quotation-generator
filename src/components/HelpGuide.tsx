import { ClipboardCheck, Copy, ScanText, Wallet, X, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { TRIP_EXPLANATIONS, TRIP_LABELS } from './form/TripConfiguration';
import { Button, IconButton } from './ui/controls';
import { Dialog } from './ui/Dialog';
import type { TripType } from '../types/quotation';

const STEPS: { icon: LucideIcon; title: string; text: string }[] = [
  {
    icon: ScanText,
    title: 'Add the flights',
    text: 'Click Scan or Paste Itinerary. Add screenshots, or paste the text copied from Sabre, Galileo or an airline site. You can also type the flights in yourself.',
  },
  {
    icon: ClipboardCheck,
    title: 'Check what was found',
    text: 'Anything marked Please check needs a look. Then click Confirm and Fill In Quotation.',
  },
  {
    icon: Wallet,
    title: 'Add passengers, baggage and fare',
    text: 'Type the base fare and the tax, as totals or per passenger. Sums like 21679*2 work. Pick the discount.',
  },
  {
    icon: Copy,
    title: 'Copy and send',
    text: 'Read the quotation on the right. Edit Text changes the wording. Copy Quotation, then paste it into WhatsApp or email.',
  },
];

function StepList({ compact }: { compact?: boolean }) {
  return (
    <ol className={compact ? 'grid gap-3 sm:grid-cols-2 xl:grid-cols-4' : 'space-y-3'}>
      {STEPS.map(({ icon: Icon, title, text }, index) => (
        <li key={title} className="flex gap-3">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-100 text-sm font-semibold text-brand-800" aria-hidden>
            {index + 1}
          </span>
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 font-semibold"><Icon aria-hidden className="size-4 text-brand-600" />{title}</p>
            <p className="text-sm text-muted">{text}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

const GOOD_TO_KNOW: [string, string][] = [
  ['Saving your work', 'Save Draft keeps a quotation on this computer. Saved Drafts opens it again. To pass one to a colleague, use Save to File and send them the file. They open it with Open File.'],
  ['The checks under the preview', 'They list anything missing or not matching, such as a fare with no passengers. Click one to jump to it.'],
  ['Baggage', 'Piece concept: a number of pieces, 23Kg each unless the airline says otherwise. Weight concept: one total weight. No single piece can be over 30Kg.'],
  ['Transit times', 'Worked out from the flights and printed between connecting flights. Switch them off under What to show in the quotation.'],
  ['Margin', 'Only for people who share quotations. Open the commission list once in Settings with the team password. The fare box then shows supplier payable and margin. Customers never see them.'],
  ['WhatsApp', 'If bold text shows with double stars in WhatsApp, choose WhatsApp under Settings, Bold text.'],
  ['Dark mode', 'The moon button at the top switches between light and dark.'],
];

export function HelpGuide({ onClose }: { onClose: () => void }) {
  return (
    <Dialog title="How to use the Flight Quotation Generator" onClose={onClose} footer={<Button tone="primary" onClick={onClose}>Close</Button>}>
      <div className="space-y-6">
        <section>
          <h3 className="mb-3 font-semibold">A quotation in four steps</h3>
          <StepList />
        </section>
        <section>
          <h3 className="mb-2 font-semibold">Trip types</h3>
          <dl className="space-y-1.5 text-sm">
            {(Object.keys(TRIP_LABELS) as TripType[]).map((type) => (
              <div key={type}><dt className="inline font-semibold">{TRIP_LABELS[type]}: </dt><dd className="inline text-muted">{TRIP_EXPLANATIONS[type]}</dd></div>
            ))}
          </dl>
        </section>
        <section>
          <h3 className="mb-2 font-semibold">Good to know</h3>
          <dl className="space-y-2 text-sm">
            {GOOD_TO_KNOW.map(([title, text]) => (
              <div key={title}><dt className="font-semibold">{title}</dt><dd className="text-muted">{text}</dd></div>
            ))}
          </dl>
        </section>
      </div>
    </Dialog>
  );
}

const HIDDEN_KEY = 'fqg.howItWorksHidden';

function wasHidden(): boolean {
  try {
    return localStorage.getItem(HIDDEN_KEY) === '1';
  } catch {
    return false;
  }
}

/** The four steps, shown on an empty form until someone closes them. */
export function HowItWorks({ onHelp }: { onHelp: () => void }) {
  const [hidden, setHidden] = useState(wasHidden);
  if (hidden) return null;
  const hide = () => {
    setHidden(true);
    try {
      localStorage.setItem(HIDDEN_KEY, '1');
    } catch {
      // Shows again next time. No harm done.
    }
  };
  return (
    <section aria-label="How it works" className="rounded-card border border-brand-200 bg-brand-50 p-4 sm:p-5">
      <header className="mb-3 flex items-center justify-between gap-2">
        <h2 className="font-semibold text-brand-800">How it works</h2>
        <div className="flex items-center gap-1">
          <Button size="sm" tone="quiet" onClick={onHelp}>Full guide</Button>
          <IconButton icon={X} label="Hide How it works" onClick={hide} />
        </div>
      </header>
      <StepList compact />
    </section>
  );
}
