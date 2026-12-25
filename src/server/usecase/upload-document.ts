import { createHash, randomUUID } from "node:crypto";
import { DrizzleQueryError } from "drizzle-orm";
import pg from "pg";
import type { PgBoss } from "pg-boss";
import type { Database } from "@/server/db/client";
import { inspectFile } from "@/server/files/inspect";
import { AppError } from "@/server/http/app-error";
import { log } from "@/server/log";
import { sendProcessDocument } from "@/server/queue/process-document";
import { findDocumentByHash, insertDocument, type DocumentRow } from "@/server/repository/documents";
import { claimQuota, type QuotaLimits } from "@/server/repository/quota";
import type { ObjectStorage } from "@/server/storage/object-storage";

type Dependencies = { db: Database; boss: PgBoss; storage: ObjectStorage; quota: QuotaLimits; aiEnabled: boolean };
type Upload = { workspaceId: string; ipKey: string; bytes: Uint8Array; filename: string };

const FOREIGN_KEY_VIOLATION = "23503";

export function aiUnavailable(): AppError {
  return new AppError("AI_UNAVAILABLE", "Reading new documents is switched off.");
}

function postgresError(error: unknown): pg.DatabaseError | null {
  const cause = error instanceof DrizzleQueryError ? error.cause : error;
  return cause instanceof pg.DatabaseError ? cause : null;
}

export async function uploadDocument({ db, boss, storage, quota, aiEnabled }: Dependencies, upload: Upload): Promise<{ document: DocumentRow; existing: boolean }> {
  const { mimeType, pageCount } = await inspectFile(upload.bytes);
  const sha256 = createHash("sha256").update(upload.bytes).digest("hex");
  const known = await findDocumentByHash(db, upload.workspaceId, sha256);
  if (known) return { document: known, existing: true };
  if (!aiEnabled) throw aiUnavailable();

  const storageKey = `uploads/${randomUUID()}`;
  await storage.put(storageKey, upload.bytes, mimeType);

  let commitSent = false;
  try {
    const document = await db.transaction(async (tx) => {
      const row = await insertDocument(tx, {
        workspaceId: upload.workspaceId,
        source: "UPLOAD",
        originalFilename: upload.filename,
        mimeType,
        byteSize: upload.bytes.byteLength,
        pageCount,
        sha256,
        storageKey,
        reservedAiCalls: 1,
        quotaIpKey: upload.ipKey,
      });
      if (row) {
        await claimQuota(tx, quota, upload);
        await sendProcessDocument(boss, tx, { documentId: row.id, attempt: row.attempt });
      }
      commitSent = true;
      return row;
    });
    if (document) return { document, existing: false };
  } catch (error) {
    const failure = postgresError(error);
    // when the connection or the server drops during COMMIT the document may exist, so keep its file; the orphan sweep decides later
    if (!commitSent || (failure && failure.severity !== "FATAL")) await removeObject(storage, storageKey);
    if (failure?.code === FOREIGN_KEY_VIOLATION) throw new AppError("WORKSPACE_REQUIRED", "This workspace has expired.");
    throw error;
  }

  // the same file arrived twice at once and the other request won
  await removeObject(storage, storageKey);
  const winner = await findDocumentByHash(db, upload.workspaceId, sha256);
  if (!winner) throw new AppError("SERVICE_UNAVAILABLE", "The document changed while it was uploaded. Try again.");
  return { document: winner, existing: true };
}

async function removeObject(storage: ObjectStorage, key: string): Promise<void> {
  try {
    await storage.delete(key);
  } catch (error) {
    log.error("unused upload was not deleted; the orphan sweep will remove it", error);
  }
}
