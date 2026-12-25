import { getDatabase } from "@/server/db/client";
import { requireDocumentId, type DocumentContext } from "@/server/http/document-route";
import { readJson } from "@/server/http/json-body";
import { limits } from "@/server/http/limits";
import { ok } from "@/server/http/respond";
import { clientIpKey, handleMutation } from "@/server/http/session";
import { reopenDocument } from "@/server/usecase/review-document";
import { revisionSchema } from "@/shared/corrections";

export const POST = handleMutation(async (request: Request, context: DocumentContext) => {
  limits().mutation.check(clientIpKey(request));
  const target = await requireDocumentId(request, context);
  const { revision } = await readJson(request, revisionSchema);
  return ok(await reopenDocument(getDatabase(), target, revision));
});
