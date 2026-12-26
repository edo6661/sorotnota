import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { getEnv } from "@/server/config/env";
import { inspectFile } from "@/server/files/inspect";
import type { TestDocument } from "@/shared/accuracy";
import type { ExtractionResult } from "@/shared/extraction";
import { jakartaDate } from "@/shared/time";
import { createProvider } from "@/worker/extraction/create-provider";
import { extract } from "@/worker/extraction/extract";
import { PROMPT_VERSION } from "@/worker/extraction/prompt";
import { DocumentFailure } from "@/worker/process-document";
import { createOcr } from "@/worker/words/ocr";
import { readWords } from "@/worker/words/read-words";
import { checkDocument, summarize, type ScoredDocument } from "./score";

// USD per million tokens from the official price page; a model without a price cannot be published
const PRICES: Record<string, { input: number; output: number }> = { "gemini-3.5-flash-lite": { input: 0.3, output: 2.5 } };
const MOCK = "mock-rules";
// a free key allows about 15 calls a minute; waiting happens outside the measured time
const CALL_INTERVAL_MS = 4_500;

const provider = createProvider(getEnv());
if (!provider) throw new Error("AI_PROVIDER must be mock or gemini");
const price = PRICES[provider.model];
if (!price && provider.model !== MOCK) throw new Error(`add the price of ${provider.model} first`);

const documents = JSON.parse(await readFile("evaluation/dataset.json", "utf8")) as TestDocument[];
const ocr = createOcr();
const signal = new AbortController().signal;
const scored: ScoredDocument[] = [];
let nextStart = 0;
try {
  for (const { key, file, capture, synthetic, truth } of documents) {
    const bytes = new Uint8Array(await readFile(path.join("evaluation/files", file)));
    if (provider.model !== MOCK) await sleep(Math.max(0, nextStart - performance.now()));
    nextStart = performance.now() + CALL_INTERVAL_MS;
    const startedAt = performance.now();
    let result: ExtractionResult | null = null;
    let reason: string | undefined;
    let tokens = { inputTokens: 0, outputTokens: 0 };
    try {
      const { mimeType } = await inspectFile(bytes);
      const { pages, pictures } = await readWords({ bytes, mimeType }, ocr, signal);
      const extracted = await extract({ provider, pages, pictures, pay: async () => {}, signal });
      result = extracted.result;
      tokens = { inputTokens: extracted.inputTokens, outputTokens: extracted.outputTokens };
    } catch (error) {
      if (!(error instanceof DocumentFailure)) throw error;
      // a quota or network problem says nothing about accuracy
      if (error.reason === "AI_UNAVAILABLE") throw new Error(`the provider failed on ${key}; run again later`, { cause: error });
      reason = error.reason;
    }
    const checks = checkDocument(truth, result);
    scored.push({ key, capture, synthetic, checks, reason, durationMs: performance.now() - startedAt, ...tokens });
    console.log(key, capture, reason ?? `${checks.filter((check) => check.expected !== check.got).length} wrong of ${checks.length}`);
  }
} finally {
  await ocr.close();
}

const report = summarize(scored, { model: provider.model, promptVersion: PROMPT_VERSION, date: jakartaDate(new Date()), price: price ?? { input: 0, output: 0 } });
if (provider.model === MOCK) {
  // fixed label rules are not the product's AI, so their score must never reach the page
  await writeFile("evaluation/mock-report.json", JSON.stringify(report, null, 2));
  console.log("mock run finished; evaluation/results.json was not touched");
} else {
  await writeFile("evaluation/results.json", `${JSON.stringify(report, null, 2)}\n`);
  console.log("evaluation/results.json written");
}
