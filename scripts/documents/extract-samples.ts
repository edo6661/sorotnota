import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { getEnv } from "@/server/config/env";
import { inspectFile } from "@/server/files/inspect";
import type { StoredSample } from "@/server/usecase/seed-samples";
import { createProvider } from "@/worker/extraction/create-provider";
import { extract } from "@/worker/extraction/extract";
import { PROMPT_VERSION } from "@/worker/extraction/prompt";
import { createOcr } from "@/worker/words/ocr";
import { openPdf } from "@/worker/words/pdf";
import { readWords } from "@/worker/words/read-words";
import { renderPage } from "@/worker/words/render-page";
import { SAMPLES } from "./samples.mjs";

// reads every sample exactly like the worker does and stores the result, whoever the provider is
const provider = createProvider(getEnv());
if (!provider) throw new Error("AI_PROVIDER must be mock or gemini");

async function firstPage(bytes: Uint8Array, mimeType: string): Promise<Uint8Array> {
  if (mimeType !== "application/pdf") return bytes;
  const { pdf, close } = await openPdf(bytes);
  try {
    return await renderPage(await pdf.getPage(1));
  } finally {
    await close();
  }
}

const ocr = createOcr();
const signal = new AbortController().signal;
const stored: StoredSample[] = [];
await mkdir("public/samples", { recursive: true });
try {
  const files = await readdir("samples/files");
  for (const { key, type, currency, hasIssues } of SAMPLES) {
    const originalFilename = files.find((name) => path.parse(name).name === key);
    if (!originalFilename) throw new Error(`${key} is missing; run samples:render first`);
    const bytes = new Uint8Array(await readFile(path.join("samples/files", originalFilename)));
    const { mimeType, pageCount } = await inspectFile(bytes);
    const { pages, wordSource, pictures } = await readWords({ bytes, mimeType }, ocr, signal);
    const { result } = await extract({ provider, pages, pictures, pay: async () => {}, signal });
    stored.push({ key, documentType: type, currency, hasIssues, originalFilename, mimeType, byteSize: bytes.byteLength, pageCount, sha256: createHash("sha256").update(bytes).digest("hex"), model: provider.model, promptVersion: PROMPT_VERSION, wordSource, result, pages });
    await sharp(await firstPage(bytes, mimeType)).resize({ width: 900, withoutEnlargement: true }).webp({ quality: 70 }).toFile(`public/samples/${key}.webp`);
    console.log(key, provider.model, wordSource, pageCount);
  }
} finally {
  await ocr.close();
}
// one line per sample keeps changes readable
await writeFile("samples/samples.json", `[\n${stored.map((sample) => JSON.stringify(sample)).join(",\n")}\n]\n`);
