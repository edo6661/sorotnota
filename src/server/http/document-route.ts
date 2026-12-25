import { getDatabase } from "@/server/db/client";
import { findDocument, type DocumentRow } from "@/server/repository/documents";
import { isUuid } from "./query";
import { notFound, requireWorkspaceOr404 } from "./session";

export type DocumentContext = { params: Promise<{ id: string }> };

// a missing workspace, a malformed id, and another workspace's document all look the same
export async function requireDocumentId(request: Request, context: DocumentContext): Promise<{ workspaceId: string; documentId: string }> {
  const workspace = await requireWorkspaceOr404(request);
  const { id } = await context.params;
  if (!isUuid(id)) throw notFound();
  return { workspaceId: workspace.id, documentId: id };
}

export async function requireDocument(request: Request, context: DocumentContext): Promise<DocumentRow> {
  const { workspaceId, documentId } = await requireDocumentId(request, context);
  const row = await findDocument(getDatabase(), workspaceId, documentId);
  if (!row) throw notFound();
  return row;
}
