import { useEffect, useRef, useState } from 'react';
import { loadImage, renderEdited, type ImageEdits } from '../../ocr/imageProcessing';

/** Shows a screenshot with its rotation and crop applied. */
export function EditedImage({ url, edits, alt, className }: {
  url: string; edits: Pick<ImageEdits, 'rotation' | 'crop'>; alt: string; className?: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);
  const { rotation, crop } = edits;

  useEffect(() => {
    let current = true;
    setFailed(false);
    loadImage(url).then((image) => {
      const target = canvas.current;
      if (!current || !target) return;
      const result = renderEdited(image, { rotation, crop });
      target.width = result.width;
      target.height = result.height;
      target.getContext('2d')?.drawImage(result, 0, 0);
    }).catch(() => current && setFailed(true));
    return () => { current = false; };
  }, [url, rotation, crop]);

  if (failed) return <p className="p-4 text-center text-sm text-danger">This image could not be opened.</p>;
  return <canvas ref={canvas} role="img" aria-label={alt} className={className} />;
}
