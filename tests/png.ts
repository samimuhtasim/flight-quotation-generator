/** Just enough PNG reading to run the image pipeline without a browser. */
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';

export interface Bitmap { width: number; height: number; rgba: Uint8ClampedArray }

export function readPng(path: string): Bitmap {
  const file = readFileSync(path);
  const width = file.readUInt32BE(16);
  const height = file.readUInt32BE(20);
  const channels = { 2: 3, 6: 4 }[file[25]];
  if (file[24] !== 8 || !channels || file[28] !== 0) throw new Error('Only 8 bit RGB or RGBA images are supported here.');
  const parts: Buffer[] = [];
  for (let at = 8; at < file.length;) {
    const size = file.readUInt32BE(at);
    if (file.toString('latin1', at + 4, at + 8) === 'IDAT') parts.push(file.subarray(at + 8, at + 8 + size));
    at += size + 12;
  }
  const raw = inflateSync(Buffer.concat(parts));
  const stride = width * channels;
  const pixels = new Uint8Array(stride * height);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x += 1) {
      const left = x >= channels ? pixels[y * stride + x - channels] : 0;
      const up = y > 0 ? pixels[(y - 1) * stride + x] : 0;
      const corner = x >= channels && y > 0 ? pixels[(y - 1) * stride + x - channels] : 0;
      const guess = left + up - corner;
      const [a, b, c] = [Math.abs(guess - left), Math.abs(guess - up), Math.abs(guess - corner)];
      const paeth = a <= b && a <= c ? left : b <= c ? up : corner;
      pixels[y * stride + x] = raw[y * (stride + 1) + 1 + x] + [0, left, up, (left + up) >> 1, paeth][filter];
    }
  }
  const rgba = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let at = 0; at < width * height; at += 1) {
    for (let channel = 0; channel < 3; channel += 1) rgba[at * 4 + channel] = pixels[at * channels + channel];
  }
  return { width, height, rgba };
}

/** Bilinear, like a canvas. */
export function enlarge({ width, height, rgba }: Bitmap, scale: number): Bitmap {
  const [w, h] = [width * scale, height * scale];
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y += 1) {
    const sy = Math.min(height - 1, Math.max(0, (y + 0.5) / scale - 0.5));
    const y0 = Math.floor(sy);
    const y1 = Math.min(height - 1, y0 + 1);
    for (let x = 0; x < w; x += 1) {
      const sx = Math.min(width - 1, Math.max(0, (x + 0.5) / scale - 0.5));
      const x0 = Math.floor(sx);
      const x1 = Math.min(width - 1, x0 + 1);
      for (let channel = 0; channel < 4; channel += 1) {
        const pick = (px: number, py: number) => rgba[(py * width + px) * 4 + channel];
        const top = pick(x0, y0) * (1 - (sx - x0)) + pick(x1, y0) * (sx - x0);
        const bottom = pick(x0, y1) * (1 - (sx - x0)) + pick(x1, y1) * (sx - x0);
        out[(y * w + x) * 4 + channel] = top * (1 - (sy - y0)) + bottom * (sy - y0);
      }
    }
  }
  return { width: w, height: h, rgba: out };
}
