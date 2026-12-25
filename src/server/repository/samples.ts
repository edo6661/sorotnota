import { and, asc, eq, notExists, notInArray, sql } from "drizzle-orm";
import type { Database } from "@/server/db/client";
import { documents, samples } from "@/server/db/schema";
import type { SampleItem } from "@/shared/documents";
import type { DocumentRow } from "./documents";

export type SampleRow = typeof samples.$inferSelect;

// keys come from requests, and PostgreSQL refuses some characters
const KEY = /^[a-z0-9-]{1,64}$/;

export async function listSamples(db: Database): Promise<SampleItem[]> {
  const { key, documentType, currency, hasIssues, originalFilename, mimeType, byteSize, pageCount } = samples;
  return db.select({ key, documentType, currency, hasIssues, originalFilename, mimeType, byteSize, pageCount }).from(samples).orderBy(asc(samples.position), asc(key));
}

export async function findSample(db: Database, key: string) {
  if (!KEY.test(key)) return null;
  const { originalFilename, mimeType, byteSize, pageCount, sha256, storageKey } = samples;
  const [row] = await db.select({ key: samples.key, originalFilename, mimeType, byteSize, pageCount, sha256, storageKey }).from(samples).where(eq(samples.key, key));
  return row ?? null;
}

export async function findSampleDocument(db: Database, workspaceId: string, key: string): Promise<DocumentRow | null> {
  const [row] = await db.select().from(documents).where(and(eq(documents.workspaceId, workspaceId), eq(documents.sampleKey, key))).limit(1);
  return row ?? null;
}

export async function replaceSamples(db: Database, rows: SampleRow[]): Promise<void> {
  await db.transaction(async (tx) => {
    for (const { key, ...values } of rows) await tx.insert(samples).values({ key, ...values }).onConflictDoUpdate({ target: samples.key, set: values });
    // a retired sample that a guest still has open goes with a later setup
    const inUse = tx.select({ one: sql`1` }).from(documents).where(eq(documents.sampleKey, samples.key));
    await tx.delete(samples).where(and(notInArray(samples.key, rows.map((row) => row.key)), notExists(inUse)));
  });
}
