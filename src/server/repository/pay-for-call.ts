import { and, eq, sql } from "drizzle-orm";
import type { Database } from "@/server/db/client";
import { documents } from "@/server/db/schema";
import { claimQuota, type QuotaLimits } from "./quota";

// commits one paid unit before an AI call; false when this run lost the document
export async function payForCall(db: Database, limits: QuotaLimits, run: { documentId: string; runId: string }): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ reserved: documents.reservedAiCalls, workspaceId: documents.workspaceId, ipKey: documents.quotaIpKey })
      .from(documents)
      .where(and(eq(documents.id, run.documentId), eq(documents.runId, run.runId)))
      .for("no key update");
    if (!row) return false;
    if (row.reserved > 0) {
      await tx.update(documents).set({ reservedAiCalls: sql`${documents.reservedAiCalls} - 1` }).where(eq(documents.id, run.documentId));
      return true;
    }
    if (!row.ipKey) throw new Error("an upload has no address key to charge");
    await claimQuota(tx, limits, { workspaceId: row.workspaceId, ipKey: row.ipKey });
    return true;
  });
}
