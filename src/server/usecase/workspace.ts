import type { Database } from "@/server/db/client";
import { createToken, hashToken, nextReset } from "@/server/domain/workspace";
import { findActiveWorkspace, insertWorkspace, type Workspace } from "@/server/repository/workspaces";

export type OpenedWorkspace = { workspace: Workspace; newToken: string | null };

export async function openWorkspace(db: Database, token: string | null, beforeCreate: () => void): Promise<OpenedWorkspace> {
  const existing = token ? await findActiveWorkspace(db, hashToken(token)) : null;
  if (existing) return { workspace: existing, newToken: null };
  // throws when the creation limit is reached; a valid cookie never gets here
  beforeCreate();
  const newToken = createToken();
  return { workspace: await insertWorkspace(db, { tokenHash: hashToken(newToken), expiresAt: nextReset(new Date()) }), newToken };
}
