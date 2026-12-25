import { getDatabase } from "@/server/db/client";
import { requireDocument, type DocumentContext } from "@/server/http/document-route";
import { handle, ok } from "@/server/http/respond";
import { findPages } from "@/server/repository/documents";

export const GET = handle(async (request: Request, context: DocumentContext) => {
  const document = await requireDocument(request, context);
  return ok(await findPages(getDatabase(), document.id));
});
