import { getEnv } from "@/server/config/env";
import { getDatabase } from "@/server/db/client";
import { requireDocumentId, type DocumentContext } from "@/server/http/document-route";
import { limits, quotaLimits } from "@/server/http/limits";
import { ok } from "@/server/http/respond";
import { clientIpKey, handleMutation } from "@/server/http/session";
import { getBoss } from "@/server/queue/sender";
import { toDetail } from "@/server/usecase/read-documents";
import { retryDocument } from "@/server/usecase/retry-document";

export const POST = handleMutation(async (request: Request, context: DocumentContext) => {
  const ipKey = clientIpKey(request);
  limits().upload.check(ipKey);
  const target = await requireDocumentId(request, context);
  const db = getDatabase();
  const document = await retryDocument({ db, boss: await getBoss(), quota: quotaLimits(), aiEnabled: getEnv().AI_PROVIDER !== "off" }, { ...target, ipKey });
  return ok(await toDetail(db, document), { status: 202 });
});
