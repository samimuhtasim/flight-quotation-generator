/**
 * One scanning session: the screenshots, what was read from them, and the
 * review being corrected. Nothing here touches the quotation form.
 */
import { useEffect, useRef, useState } from 'react';
import { today } from '../../lib/browser';
import { createId } from '../../lib/quotationFactory';
import { isAcceptedImage, loadImage, NO_EDITS, prepareForOcr, type ImageEdits } from '../../ocr/imageProcessing';
import { buildReview } from '../../ocr/itineraryParser';
import { hasCorrections, mergeReview } from '../../ocr/mergeReview';
import { EngineError, OcrProcessor } from '../../ocr/ocrProcessor';
import type { ImageCategory, OcrPage, OcrRecord, ReviewModel } from '../../types/ocr';

export interface ScanImage {
  id: string;
  name: string;
  url: string;
  edits: ImageEdits;
  /** Null means "work it out from the text". */
  category: ImageCategory | null;
  /** What was read, cleared whenever the image changes. */
  page: OcrPage | null;
  /** Size of the image the word positions refer to. */
  pageSize: { width: number; height: number } | null;
  error: string | null;
}

export interface ScanProgress {
  /** 1 for the first screenshot being read. */
  position: number;
  total: number;
  name: string;
  stage: 'loading' | 'reading';
  /** 0 to 1 across every screenshot. */
  overall: number;
}

const CANCELLED = Symbol('cancelled');

export function useScan() {
  const [images, setImages] = useState<ScanImage[]>([]);
  const [progress, setProgress] = useState<ScanProgress | null>(null);
  const [review, setReview] = useState<ReviewModel | null>(null);
  const [base, setBase] = useState<ReviewModel | null>(null);
  /** Identifies the images behind the current review, to notice later changes. */
  const [reviewedKey, setReviewedKey] = useState('');
  const [processor] = useState(() => new OcrProcessor());
  const cancel = useRef<(() => void) | null>(null);

  useEffect(() => () => processor.stop(), [processor]);

  const imagesKey = JSON.stringify(images.map(({ id, category, edits, url }) => [id, category, edits, url]));
  const change = (id: string, values: Partial<ScanImage>) =>
    setImages((list) => list.map((image) => (image.id === id ? { ...image, ...values } : image)));
  const unread = { page: null, pageSize: null, error: null };

  /** Adds the usable files and returns the names of the others. */
  const addFiles = (files: File[]): string[] => {
    const accepted = files.filter(isAcceptedImage);
    setImages((list) => [...list, ...accepted.map((file) => ({
      id: createId('img'), name: file.name || 'Pasted screenshot', url: URL.createObjectURL(file), edits: NO_EDITS, category: null, ...unread,
    }))]);
    return files.filter((file) => !accepted.includes(file)).map((file) => file.name);
  };

  const removeImage = (id: string) => setImages((list) => {
    const gone = list.find((image) => image.id === id);
    if (gone) URL.revokeObjectURL(gone.url);
    return list.filter((image) => image.id !== id);
  });

  const replaceImage = (id: string, file: File) => {
    const old = images.find((image) => image.id === id);
    if (old) URL.revokeObjectURL(old.url);
    change(id, { name: file.name, url: URL.createObjectURL(file), edits: NO_EDITS, ...unread });
  };

  /** Reads what has not been read yet, then builds or updates the review. Returns false when stopped. */
  const readImages = async (): Promise<boolean> => {
    const stopped = new Promise<never>((_, reject) => { cancel.current = () => reject(CANCELLED); });
    stopped.catch(() => undefined);
    const waiting = images.filter((image) => !image.page);
    const done = new Map<string, ScanImage>(images.filter((image) => image.page).map((image) => [image.id, image]));
    const failures: string[] = [];
    try {
      for (const [index, image] of waiting.entries()) {
        const report = (stage: ScanProgress['stage'], share: number) => setProgress({
          position: index + 1, total: waiting.length, name: image.name, stage, overall: (index + (stage === 'reading' ? share : 0)) / waiting.length,
        });
        report('loading', 0);
        try {
          const sizes = prepareForOcr(await loadImage(image.url), image.edits);
          const page = await Promise.race([processor.read(sizes, image.id, image.name, report), stopped]);
          const read = { ...image, page, pageSize: { width: sizes[0].width, height: sizes[0].height }, error: null };
          done.set(image.id, read);
          change(image.id, read);
        } catch (error) {
          if (error === CANCELLED) throw error;
          const message = error instanceof EngineError || (error instanceof Error && /could not be opened/.test(error.message))
            ? error.message
            : 'This screenshot could not be read. Reload the page and try again.';
          change(image.id, { error: message });
          failures.push(image.name);
        }
      }
    } catch {
      processor.stop();
      return false;
    } finally {
      cancel.current = null;
      setProgress(null);
    }
    if (done.size === 0) return false;

    const pages = images.flatMap((image) => {
      const read = done.get(image.id);
      return read?.page ? [{ ...read.page, imageName: image.name, category: image.category }] : [];
    });
    const fresh = buildReview(pages, today());
    if (failures.length > 0) fresh.notes.push(`Could not read ${failures.join(', ')}.`);
    setReview(review && base && hasCorrections(base, review) ? mergeReview(base, review, fresh) : fresh);
    setBase(fresh);
    setReviewedKey(imagesKey);
    return true;
  };

  const toRecord = (model: ReviewModel): Omit<OcrRecord, 'populated'> => ({
    scannedAt: new Date().toISOString(),
    images: images.filter((image) => image.page).map((image) => ({
      id: image.id,
      name: image.name,
      category: model.categories[image.id]?.category ?? 'other',
      confidence: image.page!.confidence,
      text: image.page!.rows.map((row) => row.text).join('\n'),
    })),
    review: model,
  });

  return {
    images, addFiles, removeImage, replaceImage,
    setEdits: (id: string, edits: ImageEdits) => change(id, { edits, ...unread }),
    setCategory: (id: string, category: ImageCategory | null) => change(id, { category }),
    progress, readImages, stopReading: () => cancel.current?.(),
    review, setReview,
    /** Screenshots changed after the review was built. */
    isStale: review !== null && reviewedKey !== imagesKey,
    toRecord,
    reset: () => {
      images.forEach((image) => URL.revokeObjectURL(image.url));
      setImages([]);
      setReview(null);
      setBase(null);
      setReviewedKey('');
      processor.stop();
    },
  };
}

export type Scan = ReturnType<typeof useScan>;
