import type { Env } from "@/server/config/env";
import { getEnv } from "@/server/config/env";
import { getDatabase } from "@/server/db/client";
import { hashIp } from "@/server/domain/client-ip";
import { hashToken } from "@/server/domain/workspace";
import { findActiveWorkspace, type Workspace } from "@/server/repository/workspaces";
import { AppError } from "./app-error";
import { handle } from "./respond";

export const WORKSPACE_COOKIE = "sn_workspace";
// 32 random bytes in base64url
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

export function readToken(request: Request): string | null {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const [name, value] = part.trim().split("=", 2);
    if (name === WORKSPACE_COOKIE) return value && TOKEN.test(value) ? value : null;
  }
  return null;
}

export function workspaceCookie(token: string, expiresAt: Date, env: Pick<Env, "APP_ORIGIN">): string {
  const secure = env.APP_ORIGIN.startsWith("https://") ? "; Secure" : "";
  return `${WORKSPACE_COOKIE}=${token}; Path=/; Expires=${expiresAt.toUTCString()}; HttpOnly; SameSite=Lax${secure}`;
}

export async function findSession(request: Request): Promise<Workspace | null> {
  const token = readToken(request);
  return token ? findActiveWorkspace(getDatabase(), hashToken(token)) : null;
}

export async function requireWorkspace(request: Request): Promise<Workspace> {
  const workspace = await findSession(request);
  if (!workspace) throw new AppError("WORKSPACE_REQUIRED", "This workspace has expired.");
  return workspace;
}

// for everything under one document: no workspace looks the same as someone else's document
export async function requireWorkspaceOr404(request: Request): Promise<Workspace> {
  const workspace = await findSession(request);
  if (!workspace) throw notFound();
  return workspace;
}

export function notFound(): AppError {
  return new AppError("NOT_FOUND", "Not found.");
}

export function clientIpKey(request: Request): string {
  const env = getEnv();
  return hashIp(env.TRUSTED_IP_HEADER ? request.headers.get(env.TRUSTED_IP_HEADER) : null, env.IP_HASH_SECRET);
}

// every POST, PATCH, and DELETE goes through here
export function handleMutation<A extends [Request, ...unknown[]]>(handler: (...args: A) => Promise<Response>) {
  return handle(async (...args: A) => {
    if (args[0].headers.get("origin") !== getEnv().APP_ORIGIN) throw new AppError("ORIGIN_NOT_ALLOWED", "This request came from another site.");
    return handler(...args);
  });
}
