import { setTimeout as sleep } from "node:timers/promises";
import { asc, inArray, lt, lte, sql } from "drizzle-orm";
import type { Database } from "@/server/db/client";
import { postgresError } from "@/server/db/errors";
import { documents, fileDeletions, quotaUsage, workspaces } from "@/server/db/schema";
import { DAY_MS, jakartaDate } from "@/shared/time";

const BATCH = 50;
const QUOTA_DAYS = 7;
// deadlock, serialization failure, lock timeout
const RETRYABLE = new Set(["40P01", "40001", "55P03"]);

export type ResetOptions = { signal?: AbortSignal; lockTimeoutMs?: number; delays?: number[] };

async function deleteBatch(db: Database, lockTimeoutMs: number): Promise<number> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('lock_timeout', ${`${lockTimeoutMs}ms`}, true)`);
    // this lock also stops new documents, whose foreign key needs the row
    const expired = await tx.select({ id: workspaces.id }).from(workspaces).where(lte(workspaces.expiresAt, sql`now()`)).orderBy(asc(workspaces.id)).limit(BATCH).for("update");
    if (expired.length === 0) return 0;
    const ids = expired.map((row) => row.id);
    const locked = await tx.select({ source: documents.source, storageKey: documents.storageKey }).from(documents).where(inArray(documents.workspaceId, ids)).orderBy(asc(documents.id)).for("update");
    const files = locked.filter((row) => row.source === "UPLOAD").map(({ storageKey }) => ({ storageKey }));
    if (files.length > 0) await tx.insert(fileDeletions).values(files).onConflictDoNothing();
    await tx.delete(workspaces).where(inArray(workspaces.id, ids));
    return ids.length;
  });
}

// finished batches stay finished, so a failed run can simply start again
export async function deleteExpiredWorkspaces(db: Database, { signal, lockTimeoutMs = 5_000, delays = [1_000, 2_000] }: ResetOptions = {}): Promise<number> {
  let total = 0;
  for (let failures = 0; ; ) {
    signal?.throwIfAborted();
    try {
      const count = await deleteBatch(db, lockTimeoutMs);
      if (count === 0) return total;
      total += count;
      failures = 0;
    } catch (error) {
      const delay = delays[failures];
      if (delay === undefined || !RETRYABLE.has(postgresError(error)?.code ?? "")) throw error;
      failures += 1;
      await sleep(delay, undefined, { signal });
    }
  }
}

export async function purgeOldQuota(db: Database, now = new Date()): Promise<void> {
  await db.delete(quotaUsage).where(lt(quotaUsage.day, jakartaDate(new Date(now.getTime() - QUOTA_DAYS * DAY_MS))));
}
