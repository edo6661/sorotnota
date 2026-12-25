import { describe, expect, it } from "vitest";
import { parseEnv } from "@/server/config/env";

const production = {
  APP_ENV: "production",
  APP_ORIGIN: "https://example.test",
  DATABASE_URL: "postgres://app:s3cr3t-value@db:5432/app",
  S3_ENDPOINT: "https://storage.example.test",
  S3_REGION: "auto",
  S3_BUCKET: "files",
  S3_ACCESS_KEY_ID: "key-id",
  S3_SECRET_ACCESS_KEY: "key-secret",
  IP_HASH_SECRET: "0123456789abcdef0123456789abcdef",
  TRUSTED_IP_HEADER: "cf-connecting-ip",
};

describe("parseEnv", () => {
  it("accepts a complete production environment", () => {
    expect(parseEnv(production)).toMatchObject({ APP_ENV: "production", S3_CREATE_BUCKET: false, WORKER_HEALTH_PORT: 3001 });
  });

  it.each(["APP_ORIGIN", "DATABASE_URL", "S3_ENDPOINT", "S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY", "IP_HASH_SECRET", "TRUSTED_IP_HEADER"])("rejects a missing or empty %s", (key) => {
    expect(() => parseEnv({ ...production, [key]: undefined })).toThrow(key);
    expect(() => parseEnv({ ...production, [key]: "" })).toThrow(key);
  });

  it("treats an unset APP_ENV as production", () => {
    expect(() => parseEnv({ ...production, APP_ENV: undefined, S3_SECRET_ACCESS_KEY: "local-dev-only-secret" })).toThrow("S3_SECRET_ACCESS_KEY");
  });

  it("refuses local-only secrets and http in production, but allows them locally", () => {
    const local = { ...production, APP_ORIGIN: "http://localhost:3040", DATABASE_URL: "postgres://app:local-dev-only@db:5432/app" };
    expect(() => parseEnv(local)).toThrow(/APP_ORIGIN.*DATABASE_URL/);
    expect(parseEnv({ ...local, APP_ENV: "local" }).APP_ORIGIN).toBe("http://localhost:3040");
  });

  it("refuses the mock reader in production", () => {
    expect(() => parseEnv({ ...production, AI_PROVIDER: "mock" })).toThrow("AI_PROVIDER");
  });

  it("never prints a value", () => {
    expect(() => parseEnv({ ...production, APP_ORIGIN: "https://example.test/path-secret" })).toThrow(expect.not.objectContaining({ message: expect.stringContaining("path-secret") }));
  });
});
