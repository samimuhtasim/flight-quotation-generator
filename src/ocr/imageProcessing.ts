/** Prepares a screenshot for OCR on a canvas, entirely in the browser. */
import { repairZeros } from './zeroRepair';

export interface CropBox {
  /** Fractions of the rotated image, 0 to 1. */
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ImageEdits {
  rotation: 0 | 90 | 180 | 270;
  crop: CropBox | null;
  enhance: boolean;
}

export const NO_EDITS: ImageEdits = { rotation: 0, crop: null, enhance: true };

export const ACCEPTED_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
export const isAcceptedImage = (file: File): boolean =>
  ACCEPTED_TYPES.includes(file.type) || /\.(png|jpe?g|webp)$/i.test(file.name);

const MAX_SIDE = 4200;

function createCanvas(width: number, height: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('Screenshots cannot be read in this browser. Use a current Chrome or Edge.');
  return [canvas, context];
}

export function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('This image could not be opened.'));
    image.src = url;
  });
}

/** Rotation and crop only. Used for previews and as the first step before OCR. */
export function renderEdited(image: HTMLImageElement, edits: Pick<ImageEdits, 'rotation' | 'crop'>): HTMLCanvasElement {
  const { naturalWidth: width, naturalHeight: height } = image;
  const sideways = edits.rotation % 180 !== 0;
  const [rotated, context] = createCanvas(sideways ? height : width, sideways ? width : height);
  context.fillStyle = '#fff';
  context.fillRect(0, 0, rotated.width, rotated.height);
  context.translate(rotated.width / 2, rotated.height / 2);
  context.rotate((edits.rotation * Math.PI) / 180);
  context.drawImage(image, -width / 2, -height / 2);
  if (!edits.crop) return rotated;

  const { crop } = edits;
  const [cropped, target] = createCanvas(rotated.width * crop.width, rotated.height * crop.height);
  target.drawImage(
    rotated, rotated.width * crop.x, rotated.height * crop.y, cropped.width, cropped.height, 0, 0, cropped.width, cropped.height,
  );
  return cropped;
}

const toGrey = (rgba: Uint8ClampedArray, total: number): Uint8ClampedArray => {
  const grey = new Uint8ClampedArray(total);
  for (let at = 0; at < total; at += 1) grey[at] = rgba[at * 4] * 0.299 + rgba[at * 4 + 1] * 0.587 + rgba[at * 4 + 2] * 0.114;
  return grey;
};

/** Grey, full contrast, dark text on light, with marked zeros repaired. One byte per pixel. */
export function flattenToGrey(rgba: Uint8ClampedArray, width: number, height: number): Uint8ClampedArray {
  const total = width * height;
  const grey = toGrey(rgba, total);
  const histogram = new Uint32Array(256);
  for (const level of grey) histogram[level] += 1;
  const percentile = (share: number) => {
    let seen = 0;
    for (let level = 0; level < 256; level += 1) {
      seen += histogram[level];
      if (seen >= total * share) return level;
    }
    return 255;
  };
  const [low, middle, high] = [percentile(0.01), percentile(0.5), percentile(0.99)];
  const spread = Math.max(1, high - low);
  const invert = middle < 110;
  for (let at = 0; at < total; at += 1) {
    const level = Math.max(0, Math.min(255, ((grey[at] - low) * 255) / spread));
    grey[at] = invert ? 255 - level : level;
  }
  repairZeros(grey, width, height);
  return grey;
}

/**
 * A grey image as a PGM file, which is a short header and the raw pixels.
 * Handing Tesseract a canvas makes it call toBlob, and browsers may put that
 * off for a second or more per image. This takes a few milliseconds.
 */
export function pgmFile(grey: Uint8ClampedArray, width: number, height: number): Uint8Array<ArrayBuffer> {
  const header = new TextEncoder().encode(`P5\n${width} ${height}\n255\n`);
  const file = new Uint8Array(header.length + grey.length);
  file.set(header);
  file.set(grey, header.length);
  return file;
}

/** One size of a screenshot, ready for the OCR engine. */
export interface OcrImage {
  width: number;
  height: number;
  file: Blob;
}

/** How much to enlarge a screenshot of this width for each pass. */
export const passScales = (width: number): [number, number] => (width < 900 ? [3, 2] : width < 1700 ? [2, 1.5] : [1.5, 1]);

/**
 * Screenshots have small, thin text. Tesseract reads best when letters are
 * about 30 pixels tall and dark on light, so enlarge, flatten to grey, stretch
 * the contrast and flip dark themes. Returns the same picture at two sizes,
 * because each size misses words that the other one catches.
 */
export function prepareForOcr(image: HTMLImageElement, edits: ImageEdits): OcrImage[] {
  const source = renderEdited(image, edits);
  const limit = Math.max(1, MAX_SIDE / Math.max(source.width, source.height));
  const scales = edits.enhance ? passScales(source.width).map((scale) => Math.min(scale, limit)) : [1];
  return [...new Set(scales)].map((scale) => {
    const [canvas, context] = createCanvas(source.width * scale, source.height * scale);
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    const { width, height } = canvas;
    const { data } = context.getImageData(0, 0, width, height);
    const grey = edits.enhance ? flattenToGrey(data, width, height) : toGrey(data, width * height);
    return { width, height, file: new Blob([pgmFile(grey, width, height)]) };
  });
}
