import { getDatabase } from "@/server/db/client";
import { toCsv, toJson } from "@/server/domain/export";
import { limits } from "@/server/http/limits";
import { badRequest, isUuid } from "@/server/http/query";
import { fileResponse, handle } from "@/server/http/respond";
import { clientIpKey, findSession, notFound } from "@/server/http/session";
import { nothingToExport, readExport } from "@/server/usecase/export-documents";
import { jakartaDate } from "@/shared/time";

const MAX_IDS = 100;
const FORMATS = { csv: { write: toCsv, contentType: "text/csv; charset=utf-8" }, json: { write: toJson, contentType: "application/json; charset=utf-8" } };

function parseIds(value: string | null): string[] | null {
  if (value === null) return null;
  const ids = [...new Set(value.toLowerCase().split(","))];
  if (ids.length > MAX_IDS || !ids.every(isUuid)) throw badRequest(`"ids" must be a list of up to ${MAX_IDS} document ids.`);
  return ids;
}

export const GET = handle(async (request: Request) => {
  limits().export.check(clientIpKey(request));
  const query = new URL(request.url).searchParams;
  const format = query.get("format");
  if (format !== "csv" && format !== "json") throw badRequest('The format must be "csv" or "json".');
  const ids = parseIds(query.get("ids"));
  const workspace = await findSession(request);
  if (!workspace) throw ids ? notFound() : nothingToExport();
  const body = new TextEncoder().encode(FORMATS[format].write(await readExport(getDatabase(), workspace.id, ids)));
  return fileResponse(body, { contentType: FORMATS[format].contentType, filename: `sorotnota-${jakartaDate(new Date())}.${format}`, size: body.byteLength, disposition: "attachment" });
});
