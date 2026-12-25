import { cpSync, mkdirSync, rmSync } from "node:fs";

// the legacy build also runs in browsers that are a few years old
// the browser loads these by address: the worker, image decoders for scans, and fonts that a PDF does not embed
const source = "node_modules/pdfjs-dist";
const target = "public/pdfjs";
rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });
cpSync(`${source}/legacy/build/pdf.worker.min.mjs`, `${target}/pdf.worker.min.mjs`);
for (const folder of ["wasm", "standard_fonts", "cmaps"]) cpSync(`${source}/${folder}`, `${target}/${folder}`, { recursive: true });
