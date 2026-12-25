import { getEnv, type Env } from "@/server/config/env";
import type { QuotaLimits } from "@/server/repository/quota";
import { createRateLimiter, type RateLimiter } from "./rate-limit";

const MINUTE_MS = 60_000;

type Bucket = "workspace" | "upload" | "sample" | "export" | "mutation";

// kept on globalThis so every route bundle shares the same counters
const shared = globalThis as typeof globalThis & { __sorotnotaLimits?: Record<Bucket, RateLimiter> };

export function limits(): Record<Bucket, RateLimiter> {
  if (shared.__sorotnotaLimits) return shared.__sorotnotaLimits;
  const env = getEnv();
  const perMinute = (limit: number) => createRateLimiter({ limit, windowMs: MINUTE_MS });
  shared.__sorotnotaLimits = {
    workspace: createRateLimiter({ limit: env.RATE_LIMIT_WORKSPACES_PER_HOUR, windowMs: 60 * MINUTE_MS }),
    upload: perMinute(env.RATE_LIMIT_UPLOADS_PER_MINUTE),
    sample: perMinute(env.RATE_LIMIT_SAMPLES_PER_MINUTE),
    export: perMinute(env.RATE_LIMIT_EXPORTS_PER_MINUTE),
    mutation: perMinute(env.RATE_LIMIT_MUTATIONS_PER_MINUTE),
  };
  return shared.__sorotnotaLimits;
}

export function quotaLimits(env: Env = getEnv()): QuotaLimits {
  return { WORKSPACE: env.QUOTA_WORKSPACE_PER_DAY, IP: env.QUOTA_IP_PER_DAY, TOTAL: env.QUOTA_TOTAL_PER_DAY };
}
