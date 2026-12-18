import { ImagePlus, Images, ScanText } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { pickFiles } from '../../lib/browser';
import { ACCEPTED_TYPES } from '../../ocr/imageProcessing';
import { useApp } from '../../state/AppState';
import { Button, Notice } from '../ui/controls';
import { OCRImagePreview } from './OCRImagePreview';
import type { Scan } from './useScan';

const SAMPLES = ['3-return-first', '6-fare', '1-departure-first', '5-baggage', '4-return-second', '2-departure-second'];

/** Fetches the bundled sample screenshots, in a shuffled order on purpose. */
async function loadSamples(): Promise<File[]> {
  return Promise.all(SAMPLES.map(async (name) => {
    const response = await fetch(new URL(`samples/${name}.png`, document.baseURI));
    if (!response.ok) throw new Error('Samples are missing');
    return new File([await response.blob()], `${name}.png`, { type: 'image/png' });
  }));
}

export function OCRUploader({ scan, onRead }: { scan: Scan; onRead: () => void }) {
  const { notify } = useApp();
  const [dragging, setDragging] = useState(false);
  const { images, progress } = scan;
  const waiting = images.filter((image) => !image.page).length;

  const add = (files: File[]) => {
    if (files.length === 0) return;
    const rejected = scan.addFiles(files);
    if (rejected.length > 0) notify('error', `${rejected.join(', ')} ${rejected.length === 1 ? 'is' : 'are'} not a PNG, JPG or WEBP image.`);
  };

  // Screenshots are often on the clipboard, so paste works anywhere on this screen.
  const onPaste = useRef<(event: ClipboardEvent) => void>(() => undefined);
  onPaste.current = (event) => {
    const files = [...(event.clipboardData?.files ?? [])];
    if (files.length === 0 || progress) return;
    event.preventDefault();
    add(files);
  };
  useEffect(() => {
    const listener = (event: ClipboardEvent) => onPaste.current(event);
    document.addEventListener('paste', listener);
    return () => document.removeEventListener('paste', listener);
  }, []);

  return (
    <div className="space-y-5">
      <div
        className={`rounded-card border-2 border-dashed px-4 py-8 text-center transition-colors ${dragging ? 'border-brand-600 bg-brand-50' : 'border-line-strong bg-surface'}`}
        onDragEnter={(event) => event.preventDefault()}
        onDragOver={(event) => {
          event.preventDefault();
          if (!progress) setDragging(true);
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
        }}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          if (!progress) add([...event.dataTransfer.files]);
        }}
      >
        <Images aria-hidden className="mx-auto mb-2 size-8 text-brand-600" />
        <p className="font-semibold">Drop, paste or choose itinerary screenshots</p>
        <p className="mx-auto mb-4 max-w-lg text-sm text-muted">
          PNG, JPG or WEBP, in any order. Every screenshot you add becomes part of one quotation. They are read on this computer and never uploaded.
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          <Button
            tone={images.length === 0 ? 'primary' : 'secondary'}
            icon={ImagePlus}
            disabled={progress !== null}
            onClick={async () => add(await pickFiles(ACCEPTED_TYPES.join(','), true))}
          >
            {images.length === 0 ? 'Choose Screenshots' : 'Add More'}
          </Button>
          {images.length === 0 && (
            <Button
              tone="quiet"
              onClick={async () => {
                try {
                  add(await loadSamples());
                } catch {
                  notify('error', 'The sample screenshots could not be loaded.');
                }
              }}
            >
              Try Sample Screenshots
            </Button>
          )}
        </div>
      </div>

      {images.length > 0 && (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {images.map((image) => <OCRImagePreview key={image.id} image={image} scan={scan} />)}
        </ul>
      )}

      {progress && (
        <div role="status" className="rounded-card border border-line bg-surface p-4">
          <div className="mb-2 flex items-center justify-between gap-4">
            <p className="min-w-0 truncate text-sm">
              <strong>{progress.stage === 'loading' ? 'Preparing' : 'Reading'} {progress.position} of {progress.total}</strong> {progress.name}
            </p>
            <Button size="sm" onClick={scan.stopReading}>Stop</Button>
          </div>
          <progress
            aria-label="Reading screenshots"
            value={progress.overall}
            max={1}
            className="block h-2 w-full overflow-hidden rounded-full [&::-moz-progress-bar]:bg-brand-600 [&::-webkit-progress-bar]:bg-brand-100 [&::-webkit-progress-value]:bg-brand-600"
          />
        </div>
      )}

      {images.length > 0 && !progress && (
        <div className="space-y-3">
          {scan.isStale && (
            <Notice tone="info">The screenshots changed. Read them again to update the details. Corrections you already made are kept.</Notice>
          )}
          <div className="flex flex-wrap gap-2">
            <Button tone="primary" icon={ScanText} onClick={onRead}>
              {waiting > 0 ? `Read ${waiting} ${waiting === 1 ? 'Screenshot' : 'Screenshots'}` : 'Check the Details'}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
