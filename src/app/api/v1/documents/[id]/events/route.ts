import { getDatabase } from "@/server/db/client";
import { requireDocument, type DocumentContext } from "@/server/http/document-route";
import { badRequest, isUuid, parseLimit } from "@/server/http/query";
import { handle, ok } from "@/server/http/respond";
import { listEvents } from "@/server/repository/documents";
import type { DocumentEvent } from "@/shared/documents";

export const GET = handle(async (request: Request, context: DocumentContext) => {
  const document = await requireDocument(request, context);
  const query = new URL(request.url).searchParams;
  const after = query.get("cursor");
  if (after !== null && !isUuid(after)) throw badRequest("The cursor is not valid.");
  const limit = parseLimit(query.get("limit"));
  const rows = await listEvents(getDatabase(), document.id, { after, limit: limit + 1 });
  const items = rows.slice(0, limit).map((row): DocumentEvent => ({ id: row.id, type: row.type, revision: row.revision, details: row.details, createdAt: row.createdAt.toISOString() }));
  return ok({ items, nextCursor: rows.length > limit ? items.at(-1)!.id : null });
});
