import { Crop, Replace, RotateCw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { pickFiles } from '../../lib/browser';
import { ACCEPTED_TYPES, isAcceptedImage } from '../../ocr/imageProcessing';
import { useApp } from '../../state/AppState';
import { CATEGORY_LABELS, IMAGE_CATEGORIES, type ImageCategory } from '../../types/ocr';
import { IconButton } from '../ui/controls';
import { EditedImage } from './EditedImage';
import { ImageEditor, rotateEdits } from './ImageEditor';
import type { Scan, ScanImage } from './useScan';

/** What a screenshot or pasted text shows. Left on automatic, the text decides. */
export function CategorySelect({ image, scan }: { image: ScanImage; scan: Scan }) {
  const detected = scan.review?.categories[image.id];
  return (
    <select
      aria-label={`What ${image.name} shows`}
      className="field h-9 text-sm"
      disabled={scan.progress !== null}
      value={image.category ?? ''}
      onChange={(event) => scan.setCategory(image.id, (event.target.value || null) as ImageCategory | null)}
    >
      <option value="">{detected?.automatic ? `Automatic: ${CATEGORY_LABELS[detected.category]}` : 'Work it out automatically'}</option>
      {IMAGE_CATEGORIES.map((category) => <option key={category} value={category}>{CATEGORY_LABELS[category]}</option>)}
    </select>
  );
}

/** One uploaded screenshot with everything that can be done to it. */
export function OCRImagePreview({ image, scan }: { image: ScanImage; scan: Scan }) {
  const { notify } = useApp();
  const [editing, setEditing] = useState(false);
  const busy = scan.progress !== null;

  const replace = async () => {
    const [file] = await pickFiles(ACCEPTED_TYPES.join(','));
    if (!file) return;
    if (isAcceptedImage(file)) scan.replaceImage(image.id, file);
    else notify('error', `${file.name} is not a PNG, JPG or WEBP image.`);
  };

  return (
    <li className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-line bg-surface">
      <button
        type="button"
        disabled={busy}
        aria-label={`Adjust ${image.name}`}
        className="flex h-44 items-center justify-center bg-sunken p-2"
        onClick={() => setEditing(true)}
      >
        <EditedImage url={image.url} edits={image.edits} alt={image.name} className="max-h-full max-w-full rounded-sm shadow-sm" />
      </button>
      <div className="flex flex-1 flex-col gap-2 border-t border-line p-3">
        <div className="flex items-center justify-between gap-2">
          <p className="truncate text-sm font-medium" title={image.name}>{image.name}</p>
          <span className={`shrink-0 text-[13px] ${image.error ? 'text-danger' : 'text-muted'}`}>
            {image.error ? 'Not read' : image.page ? 'Read' : 'Not read yet'}
          </span>
        </div>
        {image.error && <p className="text-[13px] text-danger">{image.error}</p>}
        <CategorySelect image={image} scan={scan} />
        <div className="-mb-1 -ml-1.5 mt-auto flex">
          <IconButton icon={RotateCw} label={`Rotate ${image.name}`} disabled={busy} onClick={() => scan.setEdits(image.id, rotateEdits(image.edits, 1))} />
          <IconButton icon={Crop} label={`Crop ${image.name}`} disabled={busy} onClick={() => setEditing(true)} />
          <IconButton icon={Replace} label={`Replace ${image.name}`} disabled={busy} onClick={() => void replace()} />
          <IconButton danger icon={Trash2} label={`Remove ${image.name}`} disabled={busy} onClick={() => scan.removeImage(image.id)} className="ml-auto" />
        </div>
      </div>
      {editing && (
        <ImageEditor
          image={image}
          onClose={() => setEditing(false)}
          onSave={(edits) => {
            if (JSON.stringify(edits) !== JSON.stringify(image.edits)) scan.setEdits(image.id, edits);
            setEditing(false);
          }}
        />
      )}
    </li>
  );
}
