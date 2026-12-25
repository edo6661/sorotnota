import { getDatabase } from "@/server/db/client";
import { requireDocument, requireDocumentId, type DocumentContext } from "@/server/http/document-route";
import { limits } from "@/server/http/limits";
import { handle, ok } from "@/server/http/respond";
import { clientIpKey, handleMutation, notFound } from "@/server/http/session";
import { deleteDocument } from "@/server/repository/documents";
import { toDetail } from "@/server/usecase/read-documents";

export const GET = handle(async (request: Request, context: DocumentContext) => ok(await toDetail(getDatabase(), await requireDocument(request, context))));

export const DELETE = handleMutation(async (request: Request, context: DocumentContext) => {
  limits().mutation.check(clientIpKey(request));
  const { workspaceId, documentId } = await requireDocumentId(request, context);
  const deleted = await getDatabase().transaction((tx) => deleteDocument(tx, workspaceId, documentId));
  if (!deleted) throw notFound();
  return ok(null);
});
