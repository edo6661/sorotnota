import { randomUUID } from "node:crypto";
import { getEnv } from "@/server/config/env";
import { createDatabase, createPool } from "@/server/db/client";
import { createBoss } from "@/server/queue/boss";
import { enqueueSystemCheck, waitForSystemCheck } from "@/server/queue/system-check";

// sends one harmless job through the real queue and waits for the running worker
const pool = createPool(getEnv().DATABASE_URL, 2);
const boss = createBoss(pool, "sender");
try {
  await boss.start();
  const id = await createDatabase(pool).transaction((tx) => enqueueSystemCheck(boss, tx, randomUUID()));
  console.log("queue ok", JSON.stringify(await waitForSystemCheck(boss, id, 20_000)));
} catch (error) {
  console.error("queue check failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await boss.stop({ graceful: false, close: false });
  await pool.end();
}
