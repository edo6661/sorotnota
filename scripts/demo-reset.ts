import { sql } from "drizzle-orm";
import { getEnv } from "@/server/config/env";
import { createDatabase, createPool } from "@/server/db/client";
import { workspaces } from "@/server/db/schema";
import { createS3Storage } from "@/server/storage/s3";
import { runDailyReset } from "@/server/usecase/daily-reset";
import { seedSamples } from "@/server/usecase/seed-samples";

// the same work as the nightly job; --all also ends the workspaces that are still open
const env = getEnv();
const pool = createPool(env.DATABASE_URL, 2);
const db = createDatabase(pool);
const storage = createS3Storage(env);
try {
  if (process.argv.includes("--all")) await db.update(workspaces).set({ expiresAt: sql`now()` });
  const result = await runDailyReset(db, storage);
  console.log("reset ok", JSON.stringify({ ...result, samples: await seedSamples(db, storage) }));
} catch (error) {
  console.error("reset failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await pool.end();
}
