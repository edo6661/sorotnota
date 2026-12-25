import { afterEach, expect, it, vi } from "vitest";
import { TEST_DATABASE_URL, TEST_S3 } from "../support/env";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
  delete (globalThis as { __sorotnotaPool?: unknown }).__sorotnotaPool;
});

async function callHealth(databaseUrl: string) {
  for (const [key, value] of Object.entries({ ...TEST_S3, APP_ENV: "local", APP_ORIGIN: "http://localhost:3040", DATABASE_URL: databaseUrl, IP_HASH_SECRET: "x".repeat(32) })) vi.stubEnv(key, value);
  const { GET } = await import("@/app/api/v1/health/route");
  const { getPool } = await import("@/server/db/client");
  const response = await GET();
  await getPool().end();
  return response;
}

it("returns 200 when the database answers", async () => {
  const response = await callHealth(TEST_DATABASE_URL);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ success: true, message: "OK", data: { status: "ok" }, error: null });
});

it("returns 503 without internal details when the database is down", async () => {
  const response = await callHealth("postgres://user:hidden@127.0.0.1:1/none");
  expect(response.status).toBe(503);
  const text = await response.text();
  expect(JSON.parse(text)).toMatchObject({ success: false, data: null, error: { code: "SERVICE_UNAVAILABLE" } });
  expect(text).not.toMatch(/127\.0\.0\.1|hidden|ECONNREFUSED/);
});
