import { getDatabase } from "@/server/db/client";
import { requireDocumentId, type DocumentContext } from "@/server/http/document-route";
import { readJson } from "@/server/http/json-body";
import { limits } from "@/server/http/limits";
import { handle, ok } from "@/server/http/respond";
import { clientIpKey, handleMutation, notFound } from "@/server/http/session";
import { deleteDocument } from "@/server/repository/documents";
import { readDocument } from "@/server/usecase/read-documents";
import { editDocument } from "@/server/usecase/review-document";
import { correctionSchema } from "@/shared/corrections";

export const GET = handle(async (request: Request, context: DocumentContext) => {
  const { workspaceId, documentId } = await requireDocumentId(request, context);
  const detail = await readDocument(getDatabase(), workspaceId, documentId);
  if (!detail) throw notFound();
  return ok(detail);
});

export const PATCH = handleMutation(async (request: Request, context: DocumentContext) => {
  limits().mutation.check(clientIpKey(request));
  const target = await requireDocumentId(request, context);
  return ok(await editDocument(getDatabase(), target, await readJson(request, correctionSchema)));
});

export const DELETE = handleMutation(async (request: Request, context: DocumentContext) => {
  limits().mutation.check(clientIpKey(request));
  const { workspaceId, documentId } = await requireDocumentId(request, context);
  const deleted = await getDatabase().transaction((tx) => deleteDocument(tx, workspaceId, documentId));
  if (!deleted) throw notFound();
  return ok(null);
});
