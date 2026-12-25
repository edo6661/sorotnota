import { and, asc, eq, inArray, sql, type SQL } from "drizzle-orm";
import type { Database, Transaction } from "@/server/db/client";
import { documentEvents, documentPages, documents, extractions, fileDeletions, lineItems } from "@/server/db/schema";
import { DOCUMENT_STATUSES, type DocumentStatus } from "@/shared/vocabulary";

export type DocumentRow = typeof documents.$inferSelect;
export type LineItemRow = typeof lineItems.$inferSelect;

// the only way to reach one document: the workspace is part of the lookup
export async function findDocument(db: Database | Transaction, workspaceId: string, id: string): Promise<DocumentRow | null> {
  const [row] = await db.select().from(documents).where(and(eq(documents.id, id), eq(documents.workspaceId, workspaceId)));
  return row ?? null;
}

// an upload is preferred over a sample with the same bytes
export async function findDocumentByHash(db: Database, workspaceId: string, sha256: string): Promise<DocumentRow | null> {
  const [row] = await db
    .select()
    .from(documents)
    .where(and(eq(documents.workspaceId, workspaceId), eq(documents.sha256, sha256)))
    .orderBy(sql`${documents.source} = 'SAMPLE'`)
    .limit(1);
  return row ?? null;
}

// null when the same file is already in the workspace
export async function insertDocument(tx: Transaction, values: typeof documents.$inferInsert): Promise<DocumentRow | null> {
  const [row] = await tx.insert(documents).values(values).onConflictDoNothing({ target: [documents.workspaceId, documents.source, documents.sha256] }).returning();
  return row ?? null;
}

export type Cursor = { createdAt: string; id: string };

export async function listDocuments(db: Database, options: { workspaceId: string; status: DocumentStatus | null; cursor: Cursor | null; limit: number }): Promise<{ rows: DocumentRow[]; next: Cursor | null }> {
  const conditions: SQL[] = [eq(documents.workspaceId, options.workspaceId)];
  if (options.status) conditions.push(eq(documents.status, options.status));
  if (options.cursor) conditions.push(sql`(${documents.createdAt}, ${documents.id}) < (${options.cursor.createdAt}::timestamptz, ${options.cursor.id}::uuid)`);
  const found = await db
    // text keeps the microseconds that a JavaScript Date would drop
    .select({ row: documents, createdAtText: sql<string>`${documents.createdAt}::text` })
    .from(documents)
    .where(and(...conditions))
    .orderBy(sql`${documents.createdAt} desc, ${documents.id} desc`)
    .limit(options.limit + 1);
  const page = found.slice(0, options.limit);
  const last = found.length > options.limit ? page.at(-1) : undefined;
  return { rows: page.map(({ row }) => row), next: last ? { createdAt: last.createdAtText, id: last.row.id } : null };
}

// the requested documents in any status, or every approved one; oldest first
export async function findForExport(tx: Transaction, workspaceId: string, ids: string[] | null): Promise<DocumentRow[]> {
  const chosen = ids ? inArray(documents.id, ids) : eq(documents.status, "APPROVED");
  return tx.select().from(documents).where(and(eq(documents.workspaceId, workspaceId), chosen)).orderBy(asc(documents.createdAt), asc(documents.id));
}

export async function countByStatus(db: Database, workspaceId: string): Promise<Record<DocumentStatus, number>> {
  const counts = Object.fromEntries(DOCUMENT_STATUSES.map((status) => [status, 0])) as Record<DocumentStatus, number>;
  const rows = await db.select({ status: documents.status, count: sql<number>`count(*)::int` }).from(documents).where(eq(documents.workspaceId, workspaceId)).groupBy(documents.status);
  for (const row of rows) counts[row.status] = row.count;
  return counts;
}

export async function findLineItems(db: Database | Transaction, documentIds: string[]): Promise<Map<string, LineItemRow[]>> {
  const byDocument = new Map<string, LineItemRow[]>(documentIds.map((id) => [id, []]));
  if (documentIds.length === 0) return byDocument;
  const rows = await db.select().from(lineItems).where(inArray(lineItems.documentId, documentIds)).orderBy(asc(lineItems.documentId), asc(lineItems.position));
  for (const row of rows) byDocument.get(row.documentId)?.push(row);
  return byDocument;
}

// other reviewed documents with the same vendor, number, currency, and total
export async function findDuplicates(db: Database | Transaction, workspaceId: string, documentIds: string[]): Promise<Map<string, { id: string; originalFilename: string }>> {
  if (documentIds.length === 0) return new Map();
  const normalized = (alias: string, column: string) => sql.raw(`lower(regexp_replace(${alias}.${column}, '[^[:alnum:]]', '', 'g'))`);
  const ids = sql.join(documentIds.map((id) => sql`${id}::uuid`), sql`, `);
  const result = await db.execute<{ id: string; other_id: string; original_filename: string }>(sql`
    select distinct on (d.id) d.id, o.id as other_id, o.original_filename
    from documents d
    join documents o on o.workspace_id = d.workspace_id and o.id <> d.id
      and o.status in ('NEEDS_REVIEW', 'APPROVED')
      and o.currency = d.currency and o.total_minor = d.total_minor
      and ${normalized("o", "vendor")} = ${normalized("d", "vendor")}
      and ${normalized("o", "document_number")} = ${normalized("d", "document_number")}
      and ${normalized("d", "vendor")} <> '' and ${normalized("d", "document_number")} <> ''
    where d.workspace_id = ${workspaceId} and d.id in (${ids})
    order by d.id, o.created_at, o.id`);
  return new Map(result.rows.map((row) => [row.id, { id: row.other_id, originalFilename: row.original_filename }]));
}

export async function findExtraction(db: Database | Transaction, documentId: string) {
  const [row] = await db.select().from(extractions).where(eq(extractions.documentId, documentId));
  return row ?? null;
}

export async function findPages(db: Database | Transaction, documentId: string) {
  return db
    .select({ pageNumber: documentPages.pageNumber, width: documentPages.width, height: documentPages.height, words: documentPages.words })
    .from(documentPages)
    .where(eq(documentPages.documentId, documentId))
    .orderBy(asc(documentPages.pageNumber));
}

export async function listEvents(db: Database, documentId: string, options: { after: string | null; limit: number }) {
  const conditions = [eq(documentEvents.documentId, documentId)];
  if (options.after) conditions.push(sql`${documentEvents.id} < ${options.after}::uuid`);
  return db.select().from(documentEvents).where(and(...conditions)).orderBy(sql`${documentEvents.id} desc`).limit(options.limit);
}

// locks the document, queues its own file for deletion, then removes the row and its children
export async function deleteDocument(tx: Transaction, workspaceId: string, id: string): Promise<boolean> {
  const [row] = await tx
    .select({ source: documents.source, storageKey: documents.storageKey })
    .from(documents)
    .where(and(eq(documents.id, id), eq(documents.workspaceId, workspaceId)))
    .for("update");
  if (!row) return false;
  if (row.source === "UPLOAD") await tx.insert(fileDeletions).values({ storageKey: row.storageKey }).onConflictDoNothing();
  await tx.delete(documents).where(eq(documents.id, id));
  return true;
}

export async function requeueFailed(tx: Transaction, workspaceId: string, id: string, values: { reservedAiCalls: number; quotaIpKey: string | null }): Promise<DocumentRow | null> {
  const [row] = await tx
    .update(documents)
    .set({ status: "QUEUED", failureReason: null, attempt: sql`${documents.attempt} + 1`, updatedAt: sql`now()`, ...values })
    .where(and(eq(documents.id, id), eq(documents.workspaceId, workspaceId), eq(documents.status, "FAILED")))
    .returning();
  if (row) await tx.insert(documentEvents).values({ documentId: id, type: "RETRIED", revision: row.revision });
  return row ?? null;
}
