import { getEnv } from "@/server/config/env";
import { getDatabase } from "@/server/db/client";
import { quotaLimits } from "@/server/http/limits";
import { handle, ok } from "@/server/http/respond";
import { clientIpKey, findSession } from "@/server/http/session";
import { readUsage } from "@/server/repository/quota";
import type { Quota } from "@/shared/documents";
import { nextJakartaMidnight } from "@/shared/time";

export const GET = handle(async (request: Request) => {
  const db = getDatabase();
  const workspace = await findSession(request);
  const limit = quotaLimits();
  const [used, ip, total] = await Promise.all([workspace ? readUsage(db, "WORKSPACE", workspace.id) : 0, readUsage(db, "IP", clientIpKey(request)), readUsage(db, "TOTAL", "*")]);
  const uploadsAvailable = getEnv().AI_PROVIDER !== "off" && used < limit.WORKSPACE && ip < limit.IP && total < limit.TOTAL;
  return ok<Quota>({ used, limit: limit.WORKSPACE, uploadsAvailable, resetsAt: nextJakartaMidnight(new Date()).toISOString() });
});
