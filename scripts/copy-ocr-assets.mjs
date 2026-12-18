// Copies the Tesseract worker, WebAssembly cores and English language data from
// node_modules into public/ocr so OCR never depends on a third party CDN.
import { cpSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const modules = join(root, 'node_modules');
const target = join(root, 'public', 'ocr');

const files = [
  ['tesseract.js/dist/worker.min.js', 'worker.min.js'],
  // The worker picks one of these three depending on what the browser supports.
  ['tesseract.js-core/tesseract-core-lstm.wasm.js', 'core/tesseract-core-lstm.wasm.js'],
  ['tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'core/tesseract-core-simd-lstm.wasm.js'],
  ['tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js', 'core/tesseract-core-relaxedsimd-lstm.wasm.js'],
  ['@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz', 'lang/eng.traineddata.gz'],
];

let copied = 0;
for (const [from, to] of files) {
  const source = join(modules, from);
  const destination = join(target, to);
  if (!existsSync(source)) {
    console.error(`Missing OCR asset: ${from}. Run "npm install" first.`);
    process.exit(1);
  }
  if (existsSync(destination) && statSync(destination).size === statSync(source).size) continue;
  mkdirSync(dirname(destination), { recursive: true });
  cpSync(source, destination);
  copied += 1;
}
console.log(copied ? `OCR assets ready (${copied} copied).` : 'OCR assets ready.');