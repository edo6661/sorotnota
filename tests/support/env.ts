// vitest.config.ts loads .env; the defaults match .env.example
export const TEST_DATABASE_URL = process.env.DATABASE_URL ?? "postgres://sorotnota:local-dev-only@localhost:5440/sorotnota";

export const TEST_S3 = {
  S3_ENDPOINT: process.env.S3_ENDPOINT ?? "http://localhost:8340",
  S3_REGION: "auto",
  S3_BUCKET: "sorotnota-test",
  S3_ACCESS_KEY_ID: "local-dev-only",
  S3_SECRET_ACCESS_KEY: "local-dev-only-secret",
};
