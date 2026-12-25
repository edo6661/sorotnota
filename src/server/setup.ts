import { getEnv } from "./config/env";
import { createPool } from "./db/client";
import { runMigrations } from "./db/migrate";
import { log } from "./log";
import { setupQueues } from "./queue/boss";
import { ensureBucket } from "./storage/s3";

// runs once before web and worker start: schema, queues, and the local bucket
async function main() {
  const env = getEnv();
  const pool = createPool(env.DATABASE_URL, 2);
  try {
    await runMigrations(pool);
    await setupQueues(pool);
    if (env.S3_CREATE_BUCKET) await ensureBucket(env);
    log.info("setup complete");
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  log.error("setup failed", error);
  process.exitCode = 1;
});
