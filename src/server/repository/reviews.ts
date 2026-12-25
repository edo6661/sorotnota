import { and, eq, sql } from "drizzle-orm";
import type { Transaction } from "@/server/db/client";
import { documentEvents, documents, lineItems } from "@/server/db/schema";
import type { Corrected } from "@/server/domain/correct";
import type { DocumentStatus, EventType } from "@/shared/vocabulary";
import type { DocumentRow } from "./documents";

// edits and status changes of one document wait for each other here
export async function lockDocument(tx: Transaction, workspaceId: string, id: string): Promise<DocumentRow | null> {
  const [row] = await tx.select().from(documents).where(and(eq(documents.id, id), eq(documents.workspaceId, workspaceId))).for("no key update");
  return row ?? null;
}

type Event = { type: EventType; details?: Record<string, unknown> };

// only call this while holding the lock
async function advance(tx: Transaction, id: string, values: Partial<typeof documents.$inferInsert>, event: Event): Promise<DocumentRow> {
  const [row] = await tx
    .update(documents)
    .set({ ...values, revision: sql`${documents.revision} + 1`, updatedAt: sql`now()` })
    .where(eq(documents.id, id))
    .returning();
  await tx.insert(documentEvents).values({ documentId: id, type: event.type, revision: row!.revision, details: event.details ?? {} });
  return row!;
}

export function changeStatus(tx: Transaction, id: string, status: DocumentStatus, event: Event): Promise<DocumentRow> {
  return advance(tx, id, { status }, event);
}

export async function saveCorrection(tx: Transaction, id: string, corrected: Corrected): Promise<DocumentRow> {
  const { fields, sources, changes } = corrected;
  const row = await advance(
    tx,
    id,
    {
      vendor: fields.vendor,
      documentNumber: fields.documentNumber,
      issueDate: fields.issueDate,
      dueDate: fields.dueDate,
      currency: fields.currency,
      subtotalMinor: fields.subtotal,
      discountMinor: fields.discount,
      taxMinor: fields.tax,
      serviceChargeMinor: fields.serviceCharge,
      totalMinor: fields.total,
      taxIncluded: fields.taxIncluded,
      fieldSources: sources,
    },
    { type: "EDITED", details: { changes } },
  );
  if (corrected.linesChanged) {
    await tx.delete(lineItems).where(eq(lineItems.documentId, id));
    if (corrected.lineItems.length > 0) {
      await tx.insert(lineItems).values(
        corrected.lineItems.map((line, position) => ({
          documentId: id,
          id: line.id,
          position,
          extractionIndex: line.extractionIndex,
          description: line.description,
          quantity: line.quantity,
          unitPriceMinor: line.unitPrice,
          lineTotalMinor: line.lineTotal,
          fieldSources: line.sources,
        })),
      );
    }
  }
  return row;
}
