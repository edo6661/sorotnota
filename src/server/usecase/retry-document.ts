import type { PgBoss } from "pg-boss";
import type { Database } from "@/server/db/client";
import { AppError } from "@/server/http/app-error";
import { sendProcessDocument } from "@/server/queue/process-document";
import { findDocument, requeueFailed, type DocumentRow } from "@/server/repository/documents";
import { claimQuota, type QuotaLimits } from "@/server/repository/quota";
import { aiUnavailable } from "./upload-document";

type Dependencies = { db: Database; boss: PgBoss; quota: QuotaLimits; aiEnabled: boolean };

export async function retryDocument({ db, boss, quota, aiEnabled }: Dependencies, input: { workspaceId: string; ipKey: string; documentId: string }): Promise<DocumentRow> {
  const current = await findDocument(db, input.workspaceId, input.documentId);
  if (!current) throw new AppError("NOT_FOUND", "Not found.");
  if (current.status !== "FAILED") throw invalidStatus(current.status);
  const paid = current.source === "UPLOAD";
  if (paid && !aiEnabled) throw aiUnavailable();

  return db.transaction(async (tx) => {
    // conditional on FAILED, so of two retries at once only one pays and sends a job
    const row = await requeueFailed(tx, input.workspaceId, input.documentId, { reservedAiCalls: paid ? 1 : 0, quotaIpKey: paid ? input.ipKey : null });
    if (!row) {
      const latest = await findDocument(tx, input.workspaceId, input.documentId);
      throw latest ? invalidStatus(latest.status) : new AppError("NOT_FOUND", "Not found.");
    }
    if (paid) await claimQuota(tx, quota, input);
    await sendProcessDocument(boss, tx, { documentId: row.id, attempt: row.attempt });
    return row;
  });
}

export function invalidStatus(status: DocumentRow["status"]): AppError {
  return new AppError("INVALID_STATUS", "The status of this document does not allow this action.", { status });
}
