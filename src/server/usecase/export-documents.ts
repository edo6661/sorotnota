import type { Database } from "@/server/db/client";
import type { ExportDocument } from "@/server/domain/export";
import { AppError } from "@/server/http/app-error";
import { findForExport, findLineItems } from "@/server/repository/documents";
import { headerValues, toLineItem } from "./read-documents";

// all approved documents, or exactly the requested ones; one snapshot, so header and lines belong together
export async function readExport(db: Database, workspaceId: string, ids: string[] | null): Promise<ExportDocument[]> {
  return db.transaction(
    async (tx) => {
      const rows = await findForExport(tx, workspaceId, ids);
      if (ids && rows.length < ids.length) throw new AppError("NOT_FOUND", "Not found.");
      const open = rows.filter((row) => row.status !== "APPROVED").map((row) => row.id);
      if (open.length > 0) throw new AppError("NOT_APPROVED", "Only approved documents can be exported.", { ids: open });
      if (rows.length === 0) throw nothingToExport();
      const lines = await findLineItems(tx, rows.map((row) => row.id));
      return rows.map((row) => ({ id: row.id, originalFilename: row.originalFilename, documentType: row.documentType, fields: headerValues(row), lineItems: (lines.get(row.id) ?? []).map(toLineItem) }));
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

export const nothingToExport = () => new AppError("NOTHING_TO_EXPORT", "There are no approved documents.");
