import { createHash, randomBytes } from "node:crypto";
import { DAY_MS, jakartaTime } from "@/shared/time";

export const RESET_HOUR = 3;

export function createToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

// workspaces live until the daily reset, 03:00 Asia/Jakarta
export function nextReset(now: Date): Date {
  const today = jakartaTime(now, RESET_HOUR);
  return today > now ? today : new Date(today.getTime() + DAY_MS);
}
