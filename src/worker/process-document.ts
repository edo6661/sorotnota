import type { Database } from "@/server/db/client";
import { log } from "@/server/log";
import type { ProcessDocumentJob } from "@/server/queue/process-document";
import { claimDocument, failRun, type ClaimedDocument } from "@/server/repository/processing";
import type { FailureReason } from "@/shared/vocabulary";

// an expected end of the run that retrying the job would not change
export class DocumentFailure extends Error {
  constructor(readonly reason: FailureReason) {
    super(reason);
    this.name = "DocumentFailure";
  }
}

// reads the document and saves the result; throws DocumentFailure, or any other error to let the queue retry
export type DocumentReader = (document: ClaimedDocument, signal: AbortSignal) => Promise<void>;

export async function processDocument(db: Database, read: DocumentReader, job: ProcessDocumentJob, signal: AbortSignal): Promise<void> {
  const document = await claimDocument(db, job);
  // deleted, finished, or retried in the meantime
  if (!document) return;
  const startedAt = performance.now();
  try {
    await read(document, signal);
    log.info("document processed", { documentId: document.id, durationMs: Math.round(performance.now() - startedAt) });
  } catch (error) {
    if (!(error instanceof DocumentFailure)) {
      log.error("processing failed, the queue may try again", error, { documentId: document.id });
      throw error;
    }
    await failRun(db, { documentId: document.id, runId: document.runId }, error.reason);
    log.info("document failed", { documentId: document.id, reason: error.reason });
  }
}
