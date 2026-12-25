import { randomUUID } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { Database } from "@/server/db/client";
import { documentEvents, documents } from "@/server/db/schema";
import type { FailureReason } from "@/shared/vocabulary";
import type { DocumentRow } from "./documents";

export type ClaimedDocument = DocumentRow & { runId: string };

// a redelivered job takes over with a new run id, which locks the older run out
export async function claimDocument(db: Database, job: { documentId: string; attempt: number }): Promise<ClaimedDocument | null> {
  const runId = randomUUID();
  const [row] = await db
    .update(documents)
    .set({ status: "PROCESSING", runId, updatedAt: sql`now()` })
    .where(and(eq(documents.id, job.documentId), eq(documents.attempt, job.attempt), inArray(documents.status, ["QUEUED", "PROCESSING"])))
    .returning();
  return row ? { ...row, runId } : null;
}

export async function failRun(db: Database, run: { documentId: string; runId: string }, reason: FailureReason): Promise<boolean> {
  return fail(db, reason, and(eq(documents.id, run.documentId), eq(documents.runId, run.runId), eq(documents.status, "PROCESSING")));
}

// the queue gave up on this attempt; a newer attempt or a finished document stays untouched
export async function failAttempt(db: Database, job: { documentId: string; attempt: number }): Promise<boolean> {
  return fail(db, "PROCESSING_ERROR", and(eq(documents.id, job.documentId), eq(documents.attempt, job.attempt), inArray(documents.status, ["QUEUED", "PROCESSING"])));
}

async function fail(db: Database, reason: FailureReason, condition: ReturnType<typeof and>): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(documents)
      .set({ status: "FAILED", failureReason: reason, runId: null, updatedAt: sql`now()` })
      .where(condition)
      .returning({ id: documents.id, revision: documents.revision });
    if (!row) return false;
    await tx.insert(documentEvents).values({ documentId: row.id, type: "FAILED", revision: row.revision, details: { reason } });
    return true;
  });
}
