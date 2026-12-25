import { getDatabase } from "@/server/db/client";
import { requireDocumentId, type DocumentContext } from "@/server/http/document-route";
import { readJson } from "@/server/http/json-body";
import { limits } from "@/server/http/limits";
import { ok } from "@/server/http/respond";
import { clientIpKey, handleMutation } from "@/server/http/session";
import { approveDocument } from "@/server/usecase/review-document";
import { approvalSchema } from "@/shared/corrections";

export const POST = handleMutation(async (request: Request, context: DocumentContext) => {
  limits().mutation.check(clientIpKey(request));
  const target = await requireDocumentId(request, context);
  return ok(await approveDocument(getDatabase(), target, await readJson(request, approvalSchema)));
});
