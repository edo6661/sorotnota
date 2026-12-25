import { getEnv } from "./config/env";
import { createDatabase, createPool } from "./db/client";
import { runMigrations } from "./db/migrate";
import { log } from "./log";
import { setupQueues } from "./queue/boss";
import { createS3Storage, ensureBucket } from "./storage/s3";
import { seedSamples } from "./usecase/seed-samples";

// runs once before web and worker start: schema, queues, the local bucket, and the samples
async function main() {
  const env = getEnv();
  const pool = createPool(env.DATABASE_URL, 2);
  try {
    await runMigrations(pool);
    await setupQueues(pool);
    if (env.S3_CREATE_BUCKET) await ensureBucket(env);
    const samples = await seedSamples(createDatabase(pool), createS3Storage(env));
    log.info("setup complete", { samples });
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  log.error("setup failed", error);
  process.exitCode = 1;
});
