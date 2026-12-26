import { eq } from "drizzle-orm";
import type { Database } from "@/server/db/client";
import { samples } from "@/server/db/schema";
import { AppError } from "@/server/http/app-error";
import { log } from "@/server/log";
import { payForCall } from "@/server/repository/pay-for-call";
import type { ClaimedDocument } from "@/server/repository/processing";
import type { QuotaLimits } from "@/server/repository/quota";
import { finishRun, type FinishedRun } from "@/server/repository/save-extraction";
import type { ObjectStorage } from "@/server/storage/object-storage";
import { extract } from "./extraction/extract";
import { PROMPT_VERSION } from "./extraction/prompt";
import type { ExtractionProvider } from "./extraction/provider";
import { DocumentFailure, type DocumentReader } from "./process-document";
import type { Ocr } from "./words/ocr";
import { readWords } from "./words/read-words";

type Dependencies = { db: Database; storage: ObjectStorage; ocr: Ocr; provider: ExtractionProvider | null; quota: QuotaLimits; delays?: number[] };

class RunLost extends Error {}

export function createReader({ db, storage, ocr, provider, quota, delays }: Dependencies): DocumentReader {
  async function readSample(document: ClaimedDocument): Promise<FinishedRun> {
    const [sample] = await db.select().from(samples).where(eq(samples.key, document.sampleKey ?? ""));
    if (!sample) throw new Error("the sample is missing");
    // a new release changed the sample, and its words no longer fit the file this guest opened
    if (sample.sha256 !== document.sha256) throw new DocumentFailure("PROCESSING_ERROR");
    const { pages, result, model, promptVersion, wordSource } = sample;
    return { pages, result, model, promptVersion, wordSource, inputTokens: 0, outputTokens: 0, durationMs: 0 };
  }

  async function readUpload(document: ClaimedDocument, signal: AbortSignal): Promise<FinishedRun> {
    if (!provider) throw new DocumentFailure("AI_UNAVAILABLE");
    const startedAt = performance.now();
    const stored = await storage.get(document.storageKey);
    if (!stored) throw new Error("the uploaded file is missing");
    const bytes = new Uint8Array(await new Response(stored.body).arrayBuffer());
    const { pages, wordSource, pictures } = await readWords({ bytes, mimeType: document.mimeType }, ocr, signal);

    const pay = async () => {
      try {
        if (!(await payForCall(db, quota, { documentId: document.id, runId: document.runId }))) throw new RunLost();
      } catch (error) {
        if (error instanceof AppError && error.code === "QUOTA_EXCEEDED") throw new DocumentFailure("QUOTA_EXCEEDED");
        throw error;
      }
    };
    const { result, inputTokens, outputTokens } = await extract({ provider, pages, pictures, pay, signal, delays });
    return { pages, wordSource, result, inputTokens, outputTokens, model: provider.model, promptVersion: PROMPT_VERSION, durationMs: Math.round(performance.now() - startedAt) };
  }

  return async (document, signal) => {
    try {
      const finished = document.source === "SAMPLE" ? await readSample(document) : await readUpload(document, signal);
      if (await finishRun(db, { documentId: document.id, runId: document.runId }, finished)) return;
    } catch (error) {
      if (!(error instanceof RunLost)) throw error;
    }
    log.info("result discarded, another run owns the document", { documentId: document.id });
  };
}
