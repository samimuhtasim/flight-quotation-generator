/**
 * Runs Tesseract in a web worker. The worker, the WebAssembly core and the
 * language data all come from this site (public/ocr), so screenshots never
 * leave the browser and no CDN is involved.
 */
import type { Block, Worker } from 'tesseract.js';
import type { OcrPage, OcrWord } from '../types/ocr';
import { combinePasses } from './combinePasses';
import type { OcrImage } from './imageProcessing';
import { buildRows } from './textLayout';

const asset = (path: string) => new URL(`ocr/${path}`, document.baseURI).href;

export type OcrStage = 'loading' | 'reading';
export type ProgressListener = (stage: OcrStage, progress: number) => void;

/** Flattens Tesseract's blocks into words with positions. */
function wordsFromBlocks(blocks: Block[] | null): OcrWord[] {
  return (blocks ?? [])
    .flatMap((block) => block.paragraphs)
    .flatMap((paragraph) => paragraph.lines)
    .flatMap((line) => line.words)
    .map((word) => ({
      text: word.text.trim(), confidence: word.confidence, x0: word.bbox.x0, y0: word.bbox.y0, x1: word.bbox.x1, y1: word.bbox.y1,
    }))
    .filter((word) => word.text !== '');
}

/** Single marks with low confidence are icons and borders, not text. */
const isNoise = (word: OcrWord) => word.confidence < 25 || (word.confidence < 60 && /^[^A-Za-z0-9]{1,2}$/.test(word.text));

/** Words worth keeping, with their positions multiplied by `scale`. */
export const readableWords = (blocks: Block[] | null, scale: number): OcrWord[] => wordsFromBlocks(blocks)
  .filter((word) => !isNoise(word))
  .map((word) => ({ ...word, x0: word.x0 * scale, y0: word.y0 * scale, x1: word.x1 * scale, y1: word.y1 * scale }));

/** The engine or its language file could not be loaded. Trying again can help. */
export class EngineError extends Error {
  constructor() { super('The text reader could not start. Check your internet connection and try again.'); }
}

/** Two engines at once only where the computer has cores to spare. */
const canRunTwo = () => (navigator.hardwareConcurrency ?? 2) >= 4;

export class OcrProcessor {
  private engines: (Promise<Worker> | undefined)[] = [];

  private listeners: (ProgressListener | undefined)[] = [];

  /** Replaced by `stop`, so a read that was waiting knows it was cancelled. */
  private session = {};

  private start(engine: number): Promise<Worker> {
    const starting = this.engines[engine] ?? (async () => {
      const { createWorker, OEM, PSM } = await import('tesseract.js');
      // Without an error handler a missing language file would leave this waiting forever.
      let fail: (reason: unknown) => void = () => undefined;
      const failure = new Promise<never>((_, reject) => { fail = reject; });
      const worker = await Promise.race([failure, createWorker('eng', OEM.LSTM_ONLY, {
        workerPath: asset('worker.min.js'),
        corePath: asset('core'),
        langPath: asset('lang'),
        workerBlobURL: false,
        // The browser's own HTTP cache is enough, and it follows new deployments.
        cacheMethod: 'none',
        logger: ({ status, progress }) => this.listeners[engine]?.(status === 'recognizing text' ? 'reading' : 'loading', progress),
        errorHandler: (reason: unknown) => fail(reason),
      })]).catch(() => { throw new EngineError(); });
      await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT, user_defined_dpi: '150' });
      return worker;
    })();
    this.engines[engine] = starting;
    starting.catch(() => { if (this.engines[engine] === starting) this.engines[engine] = undefined; });
    return starting;
  }

  /** Reads one screenshot from one or two sizes of it. Positions refer to the first. */
  async read(sizes: OcrImage[], imageId: string, imageName: string, onProgress: ProgressListener): Promise<OcrPage> {
    const { session } = this;
    const shares = sizes.map(() => 0);
    const pass = async (index: number, engine: number) => {
      this.listeners[engine] = (stage, progress) => {
        if (stage === 'reading') shares[index] = progress;
        const total = shares.reduce((sum, share) => sum + share, 0) / shares.length;
        onProgress(total > 0 ? 'reading' : 'loading', total);
      };
      const worker = await this.start(engine);
      if (this.session !== session) throw new Error('Reading was stopped.');
      const { data } = await worker.recognize(sizes[index].file, {}, { text: true, blocks: true });
      return { words: readableWords(data.blocks, sizes[0].width / sizes[index].width), confidence: data.confidence };
    };

    const results: Awaited<ReturnType<typeof pass>>[] = [];
    try {
      if (canRunTwo()) results.push(...await Promise.all(sizes.map((_, index) => pass(index, index))));
      else for (const index of sizes.keys()) results.push(await pass(index, 0));
    } finally {
      // When one engine fails the other may still report progress. Nobody should hear it.
      this.listeners = [];
    }
    return {
      imageId,
      imageName,
      category: null,
      rows: buildRows(results.map((result) => result.words).reduce(combinePasses)),
      confidence: Math.round(Math.max(...results.map((result) => result.confidence))),
    };
  }

  /** Frees the memory the engines hold, without waiting for it. The next read starts new ones. */
  stop(): void {
    const { engines } = this;
    this.engines = [];
    this.listeners = [];
    this.session = {};
    engines.forEach((engine) => engine?.then((worker) => worker.terminate()).catch(() => undefined));
  }
}
