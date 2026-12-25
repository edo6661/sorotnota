import { vi } from "vitest";
import { createTestDatabase, type TestDatabase } from "./database";
import { TEST_S3 } from "./env";

export const ORIGIN = "http://localhost:3040";

export type TestApp = TestDatabase & { close: () => Promise<void> };

// points the real route handlers at a throwaway database
export async function createTestApp(env: Record<string, string> = {}): Promise<TestApp> {
  const test = await createTestDatabase();
  const values = {
    ...TEST_S3,
    APP_ENV: "local",
    APP_ORIGIN: ORIGIN,
    DATABASE_URL: test.url,
    IP_HASH_SECRET: "test-secret-test-secret-test-secret",
    TRUSTED_IP_HEADER: "x-test-ip",
    AI_PROVIDER: "mock",
    ...env,
  };
  for (const [key, value] of Object.entries(values)) vi.stubEnv(key, value);
  return {
    ...test,
    async close() {
      const { getPool } = await import("@/server/db/client");
      const { getBoss } = await import("@/server/queue/sender");
      await (await getBoss()).stop({ graceful: false, close: false });
      await getPool().end();
      vi.unstubAllEnvs();
      await test.drop();
    },
  };
}

type RequestOptions = { method?: string; cookie?: string; origin?: string | null; ip?: string; json?: unknown; body?: BodyInit };

export function request(path: string, options: RequestOptions = {}): Request {
  const headers = new Headers();
  if (options.cookie) headers.set("cookie", options.cookie);
  if (options.origin !== null) headers.set("origin", options.origin ?? ORIGIN);
  if (options.ip) headers.set("x-test-ip", options.ip);
  if (options.json !== undefined) headers.set("content-type", "application/json");
  return new Request(`${ORIGIN}/api/v1${path}`, { method: options.method ?? "GET", headers, body: options.json === undefined ? options.body : JSON.stringify(options.json) });
}
