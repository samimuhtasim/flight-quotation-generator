import { RotateCcw, RotateCw } from 'lucide-react';
import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { CropBox, ImageEdits } from '../../ocr/imageProcessing';
import { Button, Checkbox } from '../ui/controls';
import { Dialog } from '../ui/Dialog';
import { EditedImage } from './EditedImage';
import type { ScanImage } from './useScan';

const clamp = (value: number, low = 0, high = 1) => Math.min(high, Math.max(low, value));
const MIN_SIZE = 0.03;

/** Turns the crop together with the image, a quarter turn clockwise at a time. */
export function rotateEdits(edits: ImageEdits, quarterTurns: 1 | 3): ImageEdits {
  let { crop } = edits;
  for (let turn = 0; crop && turn < quarterTurns; turn += 1) {
    crop = { x: 1 - crop.y - crop.height, y: crop.x, width: crop.height, height: crop.width };
  }
  return { ...edits, crop, rotation: ((edits.rotation + quarterTurns * 90) % 360) as ImageEdits['rotation'] };
}

type Drag = { kind: 'draw'; x: number; y: number } | { kind: 'move'; x: number; y: number; start: CropBox };

const CORNERS = [
  { key: 'nw', x: 0, y: 0 }, { key: 'ne', x: 1, y: 0 }, { key: 'sw', x: 0, y: 1 }, { key: 'se', x: 1, y: 1 },
] as const;

export function ImageEditor({ image, onClose, onSave }: { image: ScanImage; onClose: () => void; onSave: (edits: ImageEdits) => void }) {
  const [edits, setEdits] = useState(image.edits);
  const area = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const { crop } = edits;

  const locate = (event: PointerEvent) => {
    const box = area.current!.getBoundingClientRect();
    return { x: clamp((event.clientX - box.left) / box.width), y: clamp((event.clientY - box.top) / box.height) };
  };
  const setCrop = (next: CropBox | null) => setEdits((current) => ({ ...current, crop: next }));

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const point = locate(event);
    const corner = CORNERS.find(({ key }) => key === (event.target as HTMLElement).dataset.corner);
    if (crop && corner) {
      // Dragging a corner draws again from the opposite one.
      drag.current = { kind: 'draw', x: crop.x + (1 - corner.x) * crop.width, y: crop.y + (1 - corner.y) * crop.height };
    } else if (crop && point.x > crop.x && point.x < crop.x + crop.width && point.y > crop.y && point.y < crop.y + crop.height) {
      drag.current = { kind: 'move', ...point, start: crop };
    } else {
      drag.current = { kind: 'draw', ...point };
      setCrop(null);
    }
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const from = drag.current;
    if (!from) return;
    const point = locate(event);
    if (from.kind === 'move') {
      setCrop({
        ...from.start,
        x: clamp(from.start.x + point.x - from.x, 0, 1 - from.start.width),
        y: clamp(from.start.y + point.y - from.y, 0, 1 - from.start.height),
      });
      return;
    }
    const next = {
      x: Math.min(from.x, point.x), y: Math.min(from.y, point.y), width: Math.abs(point.x - from.x), height: Math.abs(point.y - from.y),
    };
    if (next.width >= MIN_SIZE && next.height >= MIN_SIZE) setCrop(next);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[event.key];
    if (!step) return;
    event.preventDefault();
    const box = crop ?? { x: 0, y: 0, width: 1, height: 1 };
    const [dx, dy] = [step[0] * 0.02, step[1] * 0.02];
    setCrop(event.shiftKey
      ? { ...box, width: clamp(box.width + dx, MIN_SIZE, 1 - box.x), height: clamp(box.height + dy, MIN_SIZE, 1 - box.y) }
      : { ...box, x: clamp(box.x + dx, 0, 1 - box.width), y: clamp(box.y + dy, 0, 1 - box.height) });
  };

  return (
    <Dialog
      size="lg"
      title={`Adjust ${image.name}`}
      onClose={onClose}
      footer={(
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button tone="primary" onClick={() => onSave(edits)}>Use This Image</Button>
        </>
      )}
    >
      <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <Button size="sm" icon={RotateCcw} onClick={() => setEdits(rotateEdits(edits, 3))}>Rotate left</Button>
        <Button size="sm" icon={RotateCw} onClick={() => setEdits(rotateEdits(edits, 1))}>Rotate right</Button>
        <Button size="sm" disabled={!crop} onClick={() => setCrop(null)}>Remove crop</Button>
        <Checkbox checked={edits.enhance} onChange={(enhance) => setEdits({ ...edits, enhance })}>Sharpen text for reading</Checkbox>
      </div>
      <p className="mb-2 text-sm text-muted">Drag over the part to keep. With the keyboard, arrows move the box and Shift with arrows resizes it.</p>
      <div className="rounded-control border border-line bg-sunken p-3 text-center">
        <div
          ref={area}
          tabIndex={0}
          role="group"
          aria-label="Crop area"
          className="relative inline-block max-w-full cursor-crosshair touch-none select-none overflow-hidden align-top"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={() => { drag.current = null; }}
          onPointerCancel={() => { drag.current = null; }}
          onKeyDown={onKeyDown}
        >
          <EditedImage url={image.url} edits={{ rotation: edits.rotation, crop: null }} alt={image.name} className="block max-h-[56dvh] max-w-full" />
          {crop && (
            <div
              className="absolute cursor-move border-2 border-brand-600 shadow-[0_0_0_9999px_rgb(16_33_63/0.5)]"
              style={{ left: `${crop.x * 100}%`, top: `${crop.y * 100}%`, width: `${crop.width * 100}%`, height: `${crop.height * 100}%` }}
            >
              {CORNERS.map(({ key, x, y }) => (
                <span
                  key={key}
                  data-corner={key}
                  className={`absolute size-4 rounded-sm border-2 border-white bg-brand-600 ${key === 'nw' || key === 'se' ? 'cursor-nwse-resize' : 'cursor-nesw-resize'}`}
                  style={{ left: `calc(${x * 100}% - 8px)`, top: `calc(${y * 100}% - 8px)` }}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </Dialog>
  );
}
