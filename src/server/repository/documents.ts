import { and, eq } from "drizzle-orm";
import type { Database } from "@/server/db/client";
import { documents } from "@/server/db/schema";

export type DocumentRow = typeof documents.$inferSelect;

// the only way to reach one document: the workspace is part of the lookup
export async function findDocument(db: Database, workspaceId: string, id: string): Promise<DocumentRow | null> {
  const [row] = await db.select().from(documents).where(and(eq(documents.id, id), eq(documents.workspaceId, workspaceId)));
  return row ?? null;
}
