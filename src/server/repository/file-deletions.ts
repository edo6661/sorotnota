import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { Database } from "@/server/db/client";
import { documents, fileDeletions } from "@/server/db/schema";
import { log } from "@/server/log";
import type { ObjectStorage } from "@/server/storage/object-storage";

const BATCH = 100;

// the given keys that a document still uses or that already wait for deletion
export async function findKnownFiles(db: Database, keys: string[]): Promise<Set<string>> {
  if (keys.length === 0) return new Set();
  const rows = await db
    .select({ key: documents.storageKey })
    .from(documents)
    .where(and(eq(documents.source, "UPLOAD"), inArray(documents.storageKey, keys)))
    .unionAll(db.select({ key: fileDeletions.storageKey }).from(fileDeletions).where(inArray(fileDeletions.storageKey, keys)));
  return new Set(rows.map((row) => row.key));
}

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
