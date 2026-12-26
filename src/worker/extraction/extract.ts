import { setTimeout as sleep } from "node:timers/promises";
import { log } from "@/server/log";
import type { ExtractionResult } from "@/shared/extraction";
import { MAX_LINE_ITEMS } from "@/shared/documents";
import { DocumentFailure } from "../process-document";
import type { PagePicture, WordPage } from "../words/types";
import { groundExtraction } from "./ground";
import type { ExtractionProvider } from "./provider";
import { aiExtractionSchema } from "./schema";

const MAX_CALLS = 3;
const CALL_TIMEOUT_MS = 45_000;
const RETRY_DELAYS_MS = [1_000, 4_000];

export type Extracted = { result: ExtractionResult; inputTokens: number; outputTokens: number };

// `pay` runs before every call and throws when the quota is used up or the run is over
export async function extract(options: { provider: ExtractionProvider; pages: WordPage[]; pictures: PagePicture[]; pay: () => Promise<void>; signal: AbortSignal; delays?: number[] }): Promise<Extracted> {
  const { provider, pages, pictures, pay, signal, delays = RETRY_DELAYS_MS } = options;
  let inputTokens = 0;
  let outputTokens = 0;
  for (let call = 1; call <= MAX_CALLS; call++) {
    signal.throwIfAborted();
    await pay();
    let data: unknown;
    try {
      const answer = await provider.extract(pages, pictures, AbortSignal.any([signal, AbortSignal.timeout(CALL_TIMEOUT_MS)]));
      inputTokens += answer.inputTokens;
      outputTokens += answer.outputTokens;
      data = answer.data;
    } catch (error) {
      signal.throwIfAborted();
      const status = error instanceof Error && "status" in error && typeof error.status === "number" ? error.status : undefined;
      log.warn("AI call failed", { call, error: error instanceof Error ? error.name : "unknown", status });
      // a wrong key or request fails the same way every time, so it must not use up more quota
      if (status !== undefined && status >= 400 && status < 500 && status !== 408 && status !== 429) break;
      if (call < MAX_CALLS) await sleep(delays[call - 1] ?? 0, undefined, { signal });
      continue;
    }
    const parsed = aiExtractionSchema.safeParse(data);
    if (!parsed.success) {
      // paths only: the answer contains document text
      log.warn("AI answer did not match the schema", { call, paths: parsed.error.issues.slice(0, 5).map((issue) => issue.path.join(".")) });
      continue;
    }
    if (parsed.data.documentType === "OTHER") throw new DocumentFailure("UNSUPPORTED_DOCUMENT");
    if (parsed.data.lineItems.length > MAX_LINE_ITEMS) throw new DocumentFailure("TOO_MUCH_CONTENT");
    return { result: groundExtraction(parsed.data, pages, parsed.data.documentType), inputTokens, outputTokens };
  }
  throw new DocumentFailure("AI_UNAVAILABLE");
}
