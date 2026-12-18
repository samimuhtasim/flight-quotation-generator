import { FileText } from 'lucide-react';
import { useContext } from 'react';
import { CATEGORY_LABELS } from '../../types/ocr';
import { EditedImage } from './EditedImage';
import { SourceContext } from './ReviewFieldControl';
import type { Scan, ScanImage } from './useScan';

/** Pasted text, with the lines a value came from marked. */
function TextSource({ item, marked }: { item: ScanImage; marked: Set<string> }) {
  return (
    <pre className="w-max min-w-full whitespace-pre text-left font-mono text-xs leading-relaxed">
      {item.text.split('\n').map((line, index) => (
        // Lines can repeat in pasted text, so the position keeps each one apart.
        <span key={index} className={`block rounded-sm px-1 ${marked.has(line.trim()) ? 'bg-brand-600/15 outline-2 outline-brand-600' : ''}`}>{line || ' '}</span>
      ))}
    </pre>
  );
}

/** The screenshot or pasted text behind the selected field, with the line it came from outlined. */
export function SourceViewer({ scan }: { scan: Scan }) {
  const { active, show } = useContext(SourceContext);
  const readImages = scan.images.filter((image) => image.page);
  const image = readImages.find((item) => item.id === active?.source.imageId) ?? readImages[0];
  if (!image) return null;

  const text = active && active.source.imageId === image.id ? active.source.text : '';
  const rows = text
    ? image.page!.rows.filter((row) => {
      const line = row.text.trim();
      return line.length > 1 && (text.includes(line) || line.includes(text));
    })
    : [];
  const box = rows.length > 0 && image.pageSize ? {
    left: Math.min(...rows.map((row) => row.x0)) / image.pageSize.width,
    top: Math.min(...rows.map((row) => row.y0)) / image.pageSize.height,
    right: Math.max(...rows.map((row) => row.x1)) / image.pageSize.width,
    bottom: Math.max(...rows.map((row) => row.y1)) / image.pageSize.height,
  } : null;
  // Rows of pasted text keep their words, so compare with the spacing squeezed out.
  const squeeze = (line: string) => line.replace(/\s+/g, ' ').trim();
  const markedRows = new Set(rows.map((row) => squeeze(row.text)));
  const marked = new Set(image.text.split('\n').filter((line) => markedRows.has(squeeze(line))).map((line) => line.trim()));
  const category = scan.review?.categories[image.id];

  return (
    <section aria-label={image.kind === 'text' ? 'Pasted text' : 'Screenshot'} className="rounded-card border border-line bg-surface">
      <header className="px-4 pb-2 pt-3">
        <h2 className="truncate font-semibold">{image.name}</h2>
        <p className="text-sm text-muted">
          {category ? `${CATEGORY_LABELS[category.category]}${category.automatic ? ', worked out automatically' : ''}` : ''}
        </p>
      </header>
      <div className="max-h-[52dvh] overflow-auto border-y border-line bg-sunken p-3 text-center">
        {image.kind === 'text' ? <TextSource item={image} marked={marked} /> : (
          <div className="relative inline-block max-w-full align-top">
            <EditedImage url={image.url} edits={image.edits} alt={image.name} className="block max-w-full" />
            {box && (
              <div
                aria-hidden
                className="absolute rounded-sm border-2 border-brand-600 bg-brand-600/10"
                style={{
                  left: `calc(${box.left * 100}% - 4px)`,
                  top: `calc(${box.top * 100}% - 4px)`,
                  width: `calc(${(box.right - box.left) * 100}% + 8px)`,
                  height: `calc(${(box.bottom - box.top) * 100}% + 8px)`,
                }}
              />
            )}
          </div>
        )}
      </div>
      <div className="space-y-2.5 px-4 py-3">
        <p className="text-sm text-muted [overflow-wrap:anywhere]">
          {text ? <><strong className="text-ink">{active!.label}</strong> was read from "{text}"</> : 'Select a field to see where it was read.'}
        </p>
        {readImages.length > 1 && (
          <ul className="flex flex-wrap gap-1.5">
            {readImages.map((item, index) => (
              <li key={item.id}>
                <button
                  type="button"
                  aria-pressed={item.id === image.id}
                  title={item.name}
                  aria-label={`Show ${item.name}`}
                  className={`flex h-12 w-14 items-center justify-center overflow-hidden rounded-md border bg-sunken p-0.5 ${item.id === image.id ? 'border-brand-600 ring-2 ring-brand-200' : 'border-line hover:border-muted'}`}
                  onClick={() => show({ fieldId: `image-${index}`, label: item.name, source: { imageId: item.id, imageName: item.name, text: '' } })}
                >
                  {item.kind === 'text'
                    ? <FileText aria-hidden className="size-5 text-muted" />
                    : <EditedImage url={item.url} edits={item.edits} alt="" className="max-h-full max-w-full" />}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
