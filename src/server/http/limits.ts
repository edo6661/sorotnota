import { getEnv } from "@/server/config/env";
import { createRateLimiter, type RateLimiter } from "./rate-limit";

const MINUTE_MS = 60_000;

type Bucket = "workspace";

// kept on globalThis so every route bundle shares the same counters
const shared = globalThis as typeof globalThis & { __sorotnotaLimits?: Record<Bucket, RateLimiter> };

export function limits(): Record<Bucket, RateLimiter> {
  const env = getEnv();
  shared.__sorotnotaLimits ??= {
    workspace: createRateLimiter({ limit: env.RATE_LIMIT_WORKSPACES_PER_HOUR, windowMs: 60 * MINUTE_MS }),
  };
  return shared.__sorotnotaLimits;
}
