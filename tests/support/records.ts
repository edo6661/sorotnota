import { randomBytes, randomUUID } from "node:crypto";
import type { Database } from "@/server/db/client";
import { documents, workspaces } from "@/server/db/schema";
import type { DocumentRow } from "@/server/repository/documents";

const hex = () => randomBytes(32).toString("hex");

export async function insertWorkspaceRow(db: Database, expiresAt = new Date(Date.now() + 3_600_000)) {
  const [row] = await db.insert(workspaces).values({ tokenHash: hex(), expiresAt }).returning();
  return row!;
}

export async function insertDocumentRow(db: Database, values: Partial<typeof documents.$inferInsert> = {}): Promise<DocumentRow> {
  const workspaceId = values.workspaceId ?? (await insertWorkspaceRow(db)).id;
  const [row] = await db
    .insert(documents)
    .values({ source: "UPLOAD", originalFilename: "receipt.pdf", mimeType: "application/pdf", byteSize: 100, pageCount: 1, sha256: hex(), storageKey: `uploads/${randomUUID()}`, ...values, workspaceId })
    .returning();
  return row!;
}
