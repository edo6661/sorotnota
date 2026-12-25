import { getEnv } from "@/server/config/env";
import { getDatabase } from "@/server/db/client";
import { limits, quotaLimits } from "@/server/http/limits";
import { readUploadedFile } from "@/server/http/multipart";
import { badRequest, decodeCursor, encodeCursor, parseLimit } from "@/server/http/query";
import { handle, ok } from "@/server/http/respond";
import { clientIpKey, findSession, handleMutation, requireWorkspace } from "@/server/http/session";
import { getBoss } from "@/server/queue/sender";
import { getStorage } from "@/server/storage/shared";
import { readDocumentList, toListItems } from "@/server/usecase/read-documents";
import { uploadDocument } from "@/server/usecase/upload-document";
import type { DocumentList, UploadResult } from "@/shared/documents";
import { DOCUMENT_STATUSES, type DocumentStatus } from "@/shared/vocabulary";

const EMPTY_COUNTS = Object.fromEntries(DOCUMENT_STATUSES.map((status) => [status, 0])) as Record<DocumentStatus, number>;

export const GET = handle(async (request: Request) => {
  const query = new URL(request.url).searchParams;
  const status = query.get("status") as DocumentStatus | null;
  if (status !== null && !DOCUMENT_STATUSES.includes(status)) throw badRequest("The status is not valid.");
  const options = { status, cursor: decodeCursor(query.get("cursor")), limit: parseLimit(query.get("limit")) };
  const workspace = await findSession(request);
  if (!workspace) return ok<DocumentList>({ items: [], nextCursor: null, counts: EMPTY_COUNTS });
  return ok(await readDocumentList(getDatabase(), { workspaceId: workspace.id, ...options }, encodeCursor));
});

export const POST = handleMutation(async (request: Request) => {
  const ipKey = clientIpKey(request);
  limits().upload.check(ipKey);
  const workspace = await requireWorkspace(request);
  const file = await readUploadedFile(request);
  const db = getDatabase();
  const { document, existing } = await uploadDocument(
    { db, boss: await getBoss(), storage: getStorage(), quota: quotaLimits(), aiEnabled: getEnv().AI_PROVIDER !== "off" },
    { workspaceId: workspace.id, ipKey, ...file },
  );
  const [item] = await toListItems(db, workspace.id, [document]);
  return ok<UploadResult>({ document: item!, existing }, { status: existing ? 200 : 201 });
});
