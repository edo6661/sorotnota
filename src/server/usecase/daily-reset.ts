import type { Database } from "@/server/db/client";
import { log } from "@/server/log";
import { deleteExpiredWorkspaces, purgeOldQuota, type ResetOptions } from "@/server/repository/daily-reset";
import { findKnownFiles } from "@/server/repository/file-deletions";
import type { ObjectStorage } from "@/server/storage/object-storage";
import { DAY_MS } from "@/shared/time";

type Storage = Pick<ObjectStorage, "list" | "delete">;

// removes uploads that no row refers to, for example after a connection was lost during COMMIT
export async function sweepOrphans(db: Database, storage: Storage, { signal, now = new Date() }: { signal?: AbortSignal; now?: Date } = {}): Promise<number> {
  let deleted = 0;
  for await (const objects of storage.list("uploads/")) {
    signal?.throwIfAborted();
    // a running upload stores its file before its row
    const old = objects.filter((object) => now.getTime() - object.modifiedAt.getTime() > DAY_MS).map((object) => object.key);
    const known = await findKnownFiles(db, old);
    for (const key of old.filter((key) => !known.has(key))) {
      await storage.delete(key);
      deleted += 1;
    }
  }
  return deleted;
}

export async function runDailyReset(db: Database, storage: Storage, options: ResetOptions = {}): Promise<{ workspaces: number; orphans: number }> {
  const workspaces = await deleteExpiredWorkspaces(db, options);
  await purgeOldQuota(db);
  const orphans = await sweepOrphans(db, storage, options);
  log.info("daily reset finished", { workspaces, orphans });
  return { workspaces, orphans };
}
