import type { PgBoss } from "pg-boss";
import type { Database } from "@/server/db/client";
import { FOREIGN_KEY_VIOLATION, postgresError } from "@/server/db/errors";
import { AppError } from "@/server/http/app-error";
import { sendProcessDocument } from "@/server/queue/process-document";
import { insertDocument, type DocumentRow } from "@/server/repository/documents";
import { findSample, findSampleDocument } from "@/server/repository/samples";

// no AI and no quota: the worker copies the stored result
export async function openSample({ db, boss }: { db: Database; boss: PgBoss }, input: { workspaceId: string; sampleKey: string }): Promise<{ document: DocumentRow; existing: boolean }> {
  const sample = await findSample(db, input.sampleKey);
  if (!sample) throw new AppError("NOT_FOUND", "Not found.");
  const known = await findSampleDocument(db, input.workspaceId, sample.key);
  if (known) return { document: known, existing: true };

  const { key: sampleKey, ...file } = sample;
  try {
    const document = await db.transaction(async (tx) => {
      const row = await insertDocument(tx, { workspaceId: input.workspaceId, source: "SAMPLE", sampleKey, ...file });
      if (row) await sendProcessDocument(boss, tx, { documentId: row.id, attempt: row.attempt });
      return row;
    });
    if (document) return { document, existing: false };
  } catch (error) {
    const failure = postgresError(error);
    if (failure?.code !== FOREIGN_KEY_VIOLATION) throw error;
    // the reset removed the workspace, or a new release removed the sample
    throw failure.constraint?.includes("sample") ? new AppError("NOT_FOUND", "Not found.") : new AppError("WORKSPACE_REQUIRED", "This workspace has expired.");
  }

  // two clicks at once: the other request won
  const winner = await findSampleDocument(db, input.workspaceId, sampleKey);
  if (!winner) throw new AppError("SERVICE_UNAVAILABLE", "The document changed while it was opened. Try again.");
  return { document: winner, existing: true };
}
