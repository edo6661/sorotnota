import { copyFile, mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { createWorker, OEM, type Worker } from "tesseract.js";
import type { RawWord } from "./types";

const PAGE_TIMEOUT_MS = 60_000;
// the engine keeps its peak memory until it ends, so it is replaced regularly and when idle
const PAGES_PER_ENGINE = 25;
const IDLE_MS = 60_000;

export type Ocr = { recognize: (png: Buffer, signal: AbortSignal) => Promise<RawWord[]>; close: () => Promise<void> };

const LANGUAGES = ["eng", "ind"];
const packages = createRequire(import.meta.url);

// the engine reads every language from one folder; without a local one it would download them
async function collectLanguages(): Promise<string> {
  const folder = await mkdtemp(path.join(tmpdir(), "sorotnota-ocr-"));
  for (const language of LANGUAGES) {
    const file = `${language}.traineddata.gz`;
    await copyFile(path.join(path.dirname(packages.resolve(`@tesseract.js-data/${language}/package.json`)), "4.0.0_best_int", file), path.join(folder, file));
  }
  return folder;
}

export function createOcr(): Ocr {
  let engine: Promise<Worker> | null = null;
  let folder: Promise<string> | null = null;
  let pages = 0;
  let idle: NodeJS.Timeout | undefined;
  let queue: Promise<unknown> = Promise.resolve();

  async function start(): Promise<Worker> {
    folder ??= collectLanguages();
    pages = 0;
    return createWorker(LANGUAGES, OEM.LSTM_ONLY, { langPath: await folder, cacheMethod: "none", gzip: true, errorHandler: () => undefined });
  }

  async function stopEngine(): Promise<void> {
    clearTimeout(idle);
    const current = engine;
    engine = null;
    await current?.then((worker) => worker.terminate(), () => undefined);
  }

  async function run(png: Buffer, signal: AbortSignal): Promise<RawWord[]> {
    signal.throwIfAborted();
    clearTimeout(idle);
    if (pages >= PAGES_PER_ENGINE) await stopEngine();
    engine ??= start();
    pages += 1;
    const worker = await engine.catch((error: unknown) => {
      engine = null;
      throw error;
    });

    const stop = Promise.withResolvers<never>();
    const onAbort = () => stop.reject(signal.reason);
    signal.addEventListener("abort", onAbort, { once: true });
    const timer = setTimeout(() => stop.reject(new Error("OCR took too long")), PAGE_TIMEOUT_MS);
    try {
      const { data } = await Promise.race([worker.recognize(png, {}, { text: false, blocks: true }), stop.promise]);
      const words = (data.blocks ?? []).flatMap((block) => block.paragraphs).flatMap((paragraph) => paragraph.lines).flatMap((line) => line.words);
      return words.map(({ text, bbox }) => ({ text, box: bbox }));
    } catch (error) {
      // a running recognition cannot be cancelled, only ended together with its engine
      await stopEngine();
      throw error;
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
      if (engine !== null) {
        idle = setTimeout(() => void stopEngine(), IDLE_MS);
        idle.unref();
      }
    }
  }

  return {
    // one page at a time keeps the memory of the worker predictable
    recognize(png, signal) {
      const result = queue.then(() => run(png, signal));
      queue = result.catch(() => undefined);
      return result;
    },
    async close() {
      await stopEngine();
      if (folder) await rm(await folder, { recursive: true, force: true });
      folder = null;
    },
  };
}
