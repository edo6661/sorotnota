import { asc, eq, sql } from "drizzle-orm";
import type { Database } from "@/server/db/client";
import { fileDeletions } from "@/server/db/schema";
import { log } from "@/server/log";
import type { ObjectStorage } from "@/server/storage/object-storage";

const BATCH = 100;

// deleting an object twice is harmless, so the row goes only after the object
export async function deletePendingFiles(db: Database, storage: Pick<ObjectStorage, "delete">): Promise<{ deleted: number; failed: number }> {
  const pending = await db.select().from(fileDeletions).orderBy(asc(fileDeletions.attempts), asc(fileDeletions.createdAt)).limit(BATCH);
  let deleted = 0;
  for (const { storageKey, attempts } of pending) {
    try {
      await storage.delete(storageKey);
      await db.delete(fileDeletions).where(eq(fileDeletions.storageKey, storageKey));
      deleted += 1;
    } catch (error) {
      log.error("file deletion failed", error, { attempts: attempts + 1 });
      await db.update(fileDeletions).set({ attempts: sql`${fileDeletions.attempts} + 1` }).where(eq(fileDeletions.storageKey, storageKey));
    }
  }
  return { deleted, failed: pending.length - deleted };
}
