import type { Database, Transaction } from "@/server/db/client";
import { countByStatus, findDocument, findDuplicates, findExtraction, findLineItems, listDocuments, type Cursor, type DocumentRow, type LineItemRow } from "@/server/repository/documents";
import type { DocumentDetail, DocumentList, DocumentListItem, LineItem } from "@/shared/documents";
import { validate, type Flag, type HeaderValues } from "@/shared/validation";
import type { DocumentStatus } from "@/shared/vocabulary";

// flags describe values, so a document without extracted values has none
const HAS_VALUES: ReadonlySet<DocumentStatus> = new Set(["NEEDS_REVIEW", "APPROVED", "REJECTED"]);

export function headerValues(row: DocumentRow): HeaderValues {
  return {
    vendor: row.vendor,
    documentNumber: row.documentNumber,
    issueDate: row.issueDate,
    dueDate: row.dueDate,
    currency: row.currency,
    subtotal: row.subtotalMinor,
    discount: row.discountMinor,
    tax: row.taxMinor,
    serviceCharge: row.serviceChargeMinor,
    total: row.totalMinor,
    taxIncluded: row.taxIncluded,
  };
}

function trimQuantity(value: string | null): string | null {
  return value?.includes(".") ? value.replace(/\.?0+$/, "") : value;
}

export function toLineItem(row: LineItemRow): LineItem {
  return { id: row.id, extractionIndex: row.extractionIndex, description: row.description, quantity: trimQuantity(row.quantity), unitPrice: row.unitPriceMinor, lineTotal: row.lineTotalMinor, sources: row.fieldSources };
}

export function flagsOf(row: DocumentRow, lines: LineItemRow[], possibleDuplicate: boolean): Flag[] {
  if (!HAS_VALUES.has(row.status)) return [];
  return validate({ fields: headerValues(row), sources: row.fieldSources, lineItems: lines.map(toLineItem), possibleDuplicate });
}

function base(row: DocumentRow) {
  return {
    id: row.id,
    source: row.source,
    sampleKey: row.sampleKey,
    originalFilename: row.originalFilename,
    mimeType: row.mimeType,
    byteSize: row.byteSize,
    pageCount: row.pageCount,
    status: row.status,
    failureReason: row.failureReason,
    documentType: row.documentType,
    revision: row.revision,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function toListItems(db: Database, workspaceId: string, rows: DocumentRow[]): Promise<DocumentListItem[]> {
  const ids = rows.filter((row) => HAS_VALUES.has(row.status)).map((row) => row.id);
  const [lines, duplicates] = await Promise.all([findLineItems(db, ids), findDuplicates(db, workspaceId, ids)]);
  return rows.map((row) => {
    const flags = flagsOf(row, lines.get(row.id) ?? [], duplicates.has(row.id));
    const blocking = flags.filter((flag) => flag.level === "BLOCKING").length;
    return {
      ...base(row),
      vendor: row.vendor,
      documentNumber: row.documentNumber,
      issueDate: row.issueDate,
      currency: row.currency,
      total: row.totalMinor,
      flagCounts: { blocking, warning: flags.length - blocking },
    };
  });
}

export async function readDocumentList(db: Database, options: { workspaceId: string; status: DocumentStatus | null; cursor: Cursor | null; limit: number }, encode: (cursor: Cursor) => string): Promise<DocumentList> {
  const [{ rows, next }, counts] = await Promise.all([listDocuments(db, options), countByStatus(db, options.workspaceId)]);
  return { items: await toListItems(db, options.workspaceId, rows), nextCursor: next ? encode(next) : null, counts };
}

export async function readDocumentFlags(db: Database | Transaction, row: DocumentRow) {
  const lines = (await findLineItems(db, [row.id])).get(row.id) ?? [];
  const duplicateOf = HAS_VALUES.has(row.status) ? ((await findDuplicates(db, row.workspaceId, [row.id])).get(row.id) ?? null) : null;
  return { lines, duplicateOf, flags: flagsOf(row, lines, duplicateOf !== null) };
}

export async function toDetail(db: Database | Transaction, row: DocumentRow): Promise<DocumentDetail> {
  const { lines, duplicateOf, flags } = await readDocumentFlags(db, row);
  const extraction = await findExtraction(db, row.id);
  return { ...base(row), fields: headerValues(row), sources: row.fieldSources, lineItems: lines.map(toLineItem), flags, duplicateOf, original: extraction?.result ?? null };
}

// one snapshot, so the revision always belongs to the values and lines next to it
export async function readDocument(db: Database, workspaceId: string, id: string): Promise<DocumentDetail | null> {
  return db.transaction(
    async (tx) => {
      const row = await findDocument(tx, workspaceId, id);
      return row && toDetail(tx, row);
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}
