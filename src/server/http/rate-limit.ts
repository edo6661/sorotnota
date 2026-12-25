import { AppError } from "./app-error";

export type RateLimiter = { check: (key: string) => void };

// fixed window in process memory; AI cost is protected separately by quota_usage
export function createRateLimiter(options: { limit: number; windowMs: number; now?: () => number }): RateLimiter {
  const now = options.now ?? Date.now;
  let windowStart = 0;
  let counts = new Map<string, number>();
  return {
    check(key) {
      const start = Math.floor(now() / options.windowMs) * options.windowMs;
      if (start !== windowStart) {
        windowStart = start;
        counts = new Map();
      }
      const used = counts.get(key) ?? 0;
      if (used >= options.limit) {
        const retryAfterSeconds = Math.max(1, Math.ceil((start + options.windowMs - now()) / 1000));
        throw new AppError("RATE_LIMITED", "Too many requests.", { retryAfterSeconds });
      }
      counts.set(key, used + 1);
    },
  };
}
