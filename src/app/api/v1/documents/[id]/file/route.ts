import { requireDocument, type DocumentContext } from "@/server/http/document-route";
import { fileResponse, handle } from "@/server/http/respond";
import { notFound } from "@/server/http/session";
import { getStorage } from "@/server/storage/shared";

export const GET = handle(async (request: Request, context: DocumentContext) => {
  const document = await requireDocument(request, context);
  const stored = await getStorage().get(document.storageKey);
  if (!stored) throw notFound();
  return fileResponse(stored.body, { contentType: document.mimeType, filename: document.originalFilename, size: stored.size, disposition: "inline" });
});
