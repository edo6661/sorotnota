import { Worker } from "node:worker_threads";

const MAX_HEAP_MB = 256;
// the heap limit does not count decoded streams, so the growth of the whole process is watched too
const MAX_GROWTH_BYTES = 350 * 1024 * 1024;
const TIMEOUT_MS = 5_000;

export type PdfPages = { pages: number } | { failure: "ENCRYPTED" | "CORRUPT" | "LIMIT"; detail: string };

// plain code, because the bundler cannot follow a worker file; "pdfjs-dist" resolves from the working directory
const SOURCE = `
const { parentPort, workerData } = require("node:worker_threads");
import("pdfjs-dist/legacy/build/pdf.mjs").then(async ({ getDocument, PasswordException, VerbosityLevel }) => {
  try {
    const pdf = await getDocument({ data: workerData, verbosity: VerbosityLevel.ERRORS, disableFontFace: true }).promise;
    await pdf.getPage(1);
    parentPort.postMessage({ pages: pdf.numPages });
  } catch (error) {
    parentPort.postMessage({ failure: error instanceof PasswordException ? "ENCRYPTED" : "CORRUPT", detail: String(error && error.name) });
  }
});`;

// a 100 KB file can unpack to gigabytes, so parsing gets its own heap and a deadline instead of taking the server down
export function countPdfPages(bytes: Uint8Array): Promise<PdfPages> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(SOURCE, { eval: true, workerData: bytes, resourceLimits: { maxOldGenerationSizeMb: MAX_HEAP_MB }, stdout: true, stderr: true });
    const before = process.memoryUsage.rss();
    const finish = (result: PdfPages) => {
      clearTimeout(timer);
      clearInterval(watch);
      resolve(result);
      void worker.terminate();
    };
    const timer = setTimeout(() => finish({ failure: "LIMIT", detail: "timeout" }), TIMEOUT_MS);
    const watch = setInterval(() => {
      if (process.memoryUsage.rss() - before > MAX_GROWTH_BYTES) finish({ failure: "LIMIT", detail: "memory" });
    }, 25);
    worker.once("message", finish);
    worker.once("error", (error: NodeJS.ErrnoException) => {
      if (error.code === "ERR_WORKER_OUT_OF_MEMORY") return finish({ failure: "LIMIT", detail: "memory" });
      // a missing module is our fault, not a damaged file
      clearTimeout(timer);
      clearInterval(watch);
      reject(error);
    });
  });
}
