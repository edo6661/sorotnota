import { describe, expect, it } from "vitest";
import { hashIp, normalizeIp } from "@/server/domain/client-ip";
import { nextReset } from "@/server/domain/workspace";
import { createRateLimiter } from "@/server/http/rate-limit";
import { nextJakartaMidnight } from "@/shared/time";

describe("Jakarta times", () => {
  it.each([
    ["2026-12-25T19:59:59.999Z", "2026-12-25T20:00:00.000Z"],
    ["2026-12-25T20:00:00.000Z", "2026-12-26T20:00:00.000Z"],
    ["2026-12-31T17:30:00.000Z", "2026-12-31T20:00:00.000Z"],
  ])("the next reset after %s is %s", (now, expected) => {
    expect(nextReset(new Date(now)).toISOString()).toBe(expected);
  });

  it("finds the next midnight", () => {
    expect(nextJakartaMidnight(new Date("2026-12-25T16:59:00Z")).toISOString()).toBe("2026-12-25T17:00:00.000Z");
    expect(nextJakartaMidnight(new Date("2026-12-25T17:00:00Z")).toISOString()).toBe("2026-12-26T17:00:00.000Z");
  });
});

describe("client addresses", () => {
  it.each([
    ["203.0.113.7", "203.0.113.7"],
    ["::ffff:203.0.113.7", "203.0.113.7"],
    ["2001:db8:1:2:3:4:5:6", "2001:db8:1:2::/64"],
    ["2001:0DB8:1:2::9", "2001:db8:1:2::/64"],
    ["2001:db8::1", "2001:db8:0:0::/64"],
    ["not an ip", null],
  ])("normalizes %s", (raw, expected) => {
    expect(normalizeIp(raw)).toBe(expected);
  });

  it("depends on the secret and groups unreadable addresses", () => {
    expect(hashIp("203.0.113.7", "a")).toMatch(/^[0-9a-f]{64}$/);
    expect(hashIp("203.0.113.7", "a")).not.toBe(hashIp("203.0.113.7", "b"));
    expect(hashIp(null, "a")).toBe(hashIp("garbage", "a"));
  });
});

describe("rate limiter", () => {
  it("blocks over the limit per key and opens again in the next window", () => {
    let now = 90_000;
    const limiter = createRateLimiter({ limit: 2, windowMs: 60_000, now: () => now });
    limiter.check("a");
    limiter.check("a");
    limiter.check("b");
    expect(() => limiter.check("a")).toThrow(expect.objectContaining({ code: "RATE_LIMITED", details: { retryAfterSeconds: 30 } }));
    now = 120_000;
    expect(() => limiter.check("a")).not.toThrow();
  });
});
