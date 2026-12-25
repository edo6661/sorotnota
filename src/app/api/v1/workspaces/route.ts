import { getEnv } from "@/server/config/env";
import { getDatabase } from "@/server/db/client";
import { limits } from "@/server/http/limits";
import { ok } from "@/server/http/respond";
import { clientIpKey, handleMutation, readToken, workspaceCookie } from "@/server/http/session";
import { openWorkspace } from "@/server/usecase/workspace";

export const POST = handleMutation(async (request: Request) => {
  const { workspace, newToken } = await openWorkspace(getDatabase(), readToken(request), () => limits().workspace.check(clientIpKey(request)));
  const data = { expiresAt: workspace.expiresAt.toISOString() };
  if (!newToken) return ok(data);
  return ok(data, { status: 201, headers: { "Set-Cookie": workspaceCookie(newToken, workspace.expiresAt, getEnv()) } });
});
