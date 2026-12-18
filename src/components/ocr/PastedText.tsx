import { ClipboardPaste, FileText, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Button, IconButton } from '../ui/controls';
import { CategorySelect } from './OCRImagePreview';
import type { Scan, ScanImage } from './useScan';

const EXAMPLE = `1 ET 319 T 30JAN SAT NBO ADD SS1 5:25 PM 7:25 PM
2 ET 680 T 30JAN SAT ADD DAC SS1 11:50 PM 10:05 AM +1`;

/** A box for itinerary text copied from a GDS screen or an airline website. */
export function PasteTextBox({ scan }: { scan: Scan }) {
  const [text, setText] = useState('');
  const add = () => {
    if (scan.addText(text)) setText('');
  };
  return (
    <div className="flex flex-col rounded-card border-2 border-dashed border-line-strong bg-surface px-4 py-5">
      <ClipboardPaste aria-hidden className="mx-auto mb-2 size-8 text-brand-600" />
      <label htmlFor="paste-itinerary" className="text-center font-semibold">Paste itinerary text</label>
      <p className="mx-auto mb-3 max-w-md text-center text-sm text-muted">
        Copy the flights from Sabre, Galileo or an airline website and paste them here.
      </p>
      <textarea
        id="paste-itinerary"
        rows={4}
        wrap="off"
        spellCheck={false}
        className="field mb-3 font-mono text-[13px] leading-snug"
        placeholder={EXAMPLE}
        value={text}
        disabled={scan.progress !== null}
        onChange={(event) => setText(event.target.value)}
      />
      <Button className="self-center" tone={text.trim() ? 'primary' : 'secondary'} disabled={!text.trim() || scan.progress !== null} onClick={add}>
        Add This Text
      </Button>
    </div>
  );
}

/** One piece of pasted text. It can be corrected here before the details are checked. */
export function PastedTextCard({ item, scan }: { item: ScanImage; scan: Scan }) {
  const busy = scan.progress !== null;
  return (
    <li className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-line bg-surface">
      <textarea
        aria-label={`Text of ${item.name}`}
        wrap="off"
        spellCheck={false}
        className="h-44 w-full resize-none bg-sunken p-2.5 font-mono text-xs leading-snug outline-none focus-visible:ring-2 focus-visible:ring-brand-600"
        value={item.text}
        disabled={busy}
        onChange={(event) => scan.updateText(item.id, event.target.value)}
      />
      <div className="flex flex-1 flex-col gap-2 border-t border-line p-3">
        <div className="flex items-center justify-between gap-2">
          <p className="flex min-w-0 items-center gap-1.5 truncate text-sm font-medium">
            <FileText aria-hidden className="size-4 shrink-0 text-muted" />{item.name}
          </p>
          <span className="shrink-0 text-[13px] text-muted">Ready</span>
        </div>
        <CategorySelect image={item} scan={scan} />
        <div className="-mb-1 -ml-1.5 mt-auto flex">
          <IconButton danger icon={Trash2} label={`Remove ${item.name}`} disabled={busy} onClick={() => scan.removeImage(item.id)} className="ml-auto" />
        </div>
      </div>
    </li>
  );
}
