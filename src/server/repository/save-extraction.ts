import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import type { Database } from "@/server/db/client";
import { documentEvents, documentPages, documents, extractions, lineItems } from "@/server/db/schema";
import { HEADER_FIELD_KEYS, LINE_FIELD_KEYS, type ExtractedField, type ExtractionResult, type FieldSource, type FieldSources, type SamplePage } from "@/shared/extraction";
import type { Currency, WordSource } from "@/shared/vocabulary";

export type FinishedRun = {
  pages: SamplePage[];
  result: ExtractionResult;
  model: string;
  promptVersion: string;
  wordSource: WordSource;
  inputTokens: number;
  outputTokens: number;
  durationMs: number;
};

function sourcesOf(fields: Partial<Record<string, ExtractedField>>, keys: readonly string[]): FieldSources {
  return Object.fromEntries(
    keys.flatMap((key): [string, FieldSource][] => {
      const field = fields[key];
      return field ? [[key, { origin: "AI", wordIds: field.wordIds, grounded: field.grounded, candidates: field.candidates }]] : [];
    }),
  );
}

const textOf = (field: ExtractedField | undefined) => (typeof field?.value === "string" ? field.value : null);
const numberOf = (field: ExtractedField | undefined) => (typeof field?.value === "number" ? field.value : null);

// false when this run no longer owns the document: it was deleted, taken over, or already finished
export async function finishRun(db: Database, run: { documentId: string; runId: string }, finished: FinishedRun): Promise<boolean> {
  const { fields, lineItems: lines, documentType } = finished.result;
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(documents)
      .set({
        status: "NEEDS_REVIEW",
        runId: null,
        revision: sql`${documents.revision} + 1`,
        updatedAt: sql`now()`,
        documentType,
        vendor: textOf(fields.vendor),
        documentNumber: textOf(fields.documentNumber),
        issueDate: textOf(fields.issueDate),
        dueDate: textOf(fields.dueDate),
        currency: textOf(fields.currency) as Currency | null,
        subtotalMinor: numberOf(fields.subtotal),
        discountMinor: numberOf(fields.discount),
        taxMinor: numberOf(fields.tax),
        serviceChargeMinor: numberOf(fields.serviceCharge),
        totalMinor: numberOf(fields.total),
        taxIncluded: fields.taxIncluded?.value === true,
        fieldSources: sourcesOf(fields, HEADER_FIELD_KEYS),
      })
      .where(and(eq(documents.id, run.documentId), eq(documents.runId, run.runId), eq(documents.status, "PROCESSING")))
      .returning({ revision: documents.revision });
    if (!row) return false;

    const documentId = run.documentId;
    await tx.insert(documentPages).values(finished.pages.map((page) => ({ documentId, ...page })));
    await tx.insert(extractions).values({
      documentId,
      runId: run.runId,
      result: finished.result,
      model: finished.model,
      promptVersion: finished.promptVersion,
      wordSource: finished.wordSource,
      inputTokens: finished.inputTokens,
      outputTokens: finished.outputTokens,
      durationMs: finished.durationMs,
    });
    if (lines.length > 0) {
      await tx.insert(lineItems).values(
        lines.map((line, position) => ({
          documentId,
          id: randomUUID(),
          position,
          extractionIndex: position,
          description: textOf(line.description),
          quantity: textOf(line.quantity),
          unitPriceMinor: numberOf(line.unitPrice),
          lineTotalMinor: numberOf(line.lineTotal),
          fieldSources: sourcesOf(line, LINE_FIELD_KEYS),
        })),
      );
    }
    await tx.insert(documentEvents).values({ documentId, type: "EXTRACTED", revision: row.revision });
    return true;
  });
}
