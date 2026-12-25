import { and, eq, gt, sql } from "drizzle-orm";
import type { Database } from "@/server/db/client";
import { workspaces } from "@/server/db/schema";

export type Workspace = { id: string; expiresAt: Date };

const columns = { id: workspaces.id, expiresAt: workspaces.expiresAt };

export async function findActiveWorkspace(db: Database, tokenHash: string): Promise<Workspace | null> {
  const [row] = await db.select(columns).from(workspaces).where(and(eq(workspaces.tokenHash, tokenHash), gt(workspaces.expiresAt, sql`now()`)));
  return row ?? null;
}

export async function insertWorkspace(db: Database, values: { tokenHash: string; expiresAt: Date }): Promise<Workspace> {
  const [row] = await db.insert(workspaces).values(values).returning(columns);
  if (!row) throw new Error("workspace insert returned no row");
  return row;
}
