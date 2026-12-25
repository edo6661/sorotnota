import type { Database, Transaction } from "@/server/db/client";
import { correct } from "@/server/domain/correct";
import { AppError } from "@/server/http/app-error";
import { invalidFields } from "@/server/http/json-body";
import { findLineItems, findPages, type DocumentRow } from "@/server/repository/documents";
import { changeStatus, lockDocument, saveCorrection } from "@/server/repository/reviews";
import type { Approval, Correction } from "@/shared/corrections";
import type { DocumentDetail } from "@/shared/documents";
import type { DocumentStatus } from "@/shared/vocabulary";
import { headerValues, readDocumentFlags, toDetail, toLineItem } from "./read-documents";
import { invalidStatus } from "./retry-document";

export type Target = { workspaceId: string; documentId: string };

// locks the document, then checks that the person decided on what is stored now
function reviewed(db: Database, target: Target, revision: number, from: DocumentStatus[], act: (tx: Transaction, row: DocumentRow) => Promise<DocumentRow>): Promise<DocumentDetail> {
  return db.transaction(async (tx) => {
    const row = await lockDocument(tx, target.workspaceId, target.documentId);
    if (!row) throw new AppError("NOT_FOUND", "Not found.");
    if (!from.includes(row.status)) throw invalidStatus(row.status);
    if (row.revision !== revision) throw new AppError("REVISION_CONFLICT", "This document was changed somewhere else.", { revision: row.revision });
    return toDetail(tx, await act(tx, row));
  });
}

// paths whose clicked words are not on this document
async function unknownWords(tx: Transaction, documentId: string, correction: Correction): Promise<string[]> {
  const picked: { path: string; wordIds: number[] }[] = [];
  for (const [key, edit] of Object.entries(correction.fields ?? {})) if (edit?.wordIds?.length) picked.push({ path: key, wordIds: edit.wordIds });
  for (const { id, ...line } of correction.lineItems ?? []) {
    for (const [key, edit] of Object.entries(line)) if (edit?.wordIds?.length) picked.push({ path: `lineItems.${id}.${key}`, wordIds: edit.wordIds });
  }
  if (picked.length === 0) return [];
  const known = new Set((await findPages(tx, documentId)).flatMap((page) => page.words.map((word) => word.id)));
  return picked.filter(({ wordIds }) => wordIds.some((id) => !known.has(id))).map(({ path }) => path);
}

export function editDocument(db: Database, target: Target, correction: Correction): Promise<DocumentDetail> {
  return reviewed(db, target, correction.revision, ["NEEDS_REVIEW"], async (tx, row) => {
    const unknown = await unknownWords(tx, row.id, correction);
    if (unknown.length > 0) throw invalidFields(unknown);
    const lines = (await findLineItems(tx, [row.id])).get(row.id) ?? [];
    const corrected = correct({ fields: headerValues(row), sources: row.fieldSources, lineItems: lines.map(toLineItem) }, correction);
    // saving the same values again is not a new revision
    return corrected.changes.length === 0 ? row : saveCorrection(tx, row.id, corrected);
  });
}

export function approveDocument(db: Database, target: Target, { revision, confirmedWarnings }: Approval): Promise<DocumentDetail> {
  return reviewed(db, target, revision, ["NEEDS_REVIEW"], async (tx, row) => {
    const { flags } = await readDocumentFlags(tx, row);
    const blocking = flags.filter((flag) => flag.level === "BLOCKING");
    if (blocking.length > 0) throw new AppError("REQUIRED_FIELDS_MISSING", "Required values are missing.", { paths: blocking.map((flag) => flag.path) });
    const confirmed = (code: string, path: string | null) => confirmedWarnings.some((warning) => warning.code === code && warning.path === path);
    if (flags.some((flag) => !confirmed(flag.code, flag.path))) throw new AppError("WARNINGS_NOT_CONFIRMED", "Some warnings are not confirmed.", { flags });
    return changeStatus(tx, row.id, "APPROVED", { type: "APPROVED", details: { confirmedWarnings: flags.map(({ code, path }) => ({ code, path })) } });
  });
}

export function rejectDocument(db: Database, target: Target, revision: number): Promise<DocumentDetail> {
  return reviewed(db, target, revision, ["NEEDS_REVIEW"], (tx, row) => changeStatus(tx, row.id, "REJECTED", { type: "REJECTED" }));
}

export function reopenDocument(db: Database, target: Target, revision: number): Promise<DocumentDetail> {
  return reviewed(db, target, revision, ["APPROVED", "REJECTED"], (tx, row) => changeStatus(tx, row.id, "NEEDS_REVIEW", { type: "REOPENED" }));
}
