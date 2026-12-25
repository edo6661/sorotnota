import type { Job } from "pg-boss";
import { createPool, isDatabaseUp } from "@/server/db/client";
import { log } from "@/server/log";
import { createBoss } from "@/server/queue/boss";
import { SYSTEM_CHECK } from "@/server/queue/queues";

const SHUTDOWN_TIMEOUT_MS = 30_000;

export type WorkerRuntime = { isReady: () => Promise<boolean>; stop: () => Promise<void> };

export async function startWorker(options: { databaseUrl: string }): Promise<WorkerRuntime> {
  const pool = createPool(options.databaseUrl);
  const boss = createBoss(pool, "worker");
  let running = false;

  try {
    await boss.start();
    await boss.work(SYSTEM_CHECK, { pollingIntervalSeconds: 1 }, async ([job]: Job<{ nonce: string }>[]) => ({ nonce: job?.data.nonce, handled: true }));
  } catch (error) {
    // the caller retries with a new runtime, so leave nothing of this one behind
    await boss.stop({ graceful: false, close: false }).catch(() => undefined);
    await pool.end();
    throw error;
  }
  running = true;
  log.info("worker started");

  return {
    isReady: async () => running && (await isDatabaseUp(pool)),
    async stop() {
      if (!running) return;
      running = false;
      await boss.stop({ graceful: true, close: false, timeout: SHUTDOWN_TIMEOUT_MS });
      await pool.end();
      log.info("worker stopped");
    },
  };
}
