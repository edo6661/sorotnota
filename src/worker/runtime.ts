import type { Job } from "pg-boss";
import { createDatabase, createPool, isDatabaseUp, type Database } from "@/server/db/client";
import { log } from "@/server/log";
import { createBoss } from "@/server/queue/boss";
import type { ProcessDocumentJob } from "@/server/queue/process-document";
import { DAILY_RESET, DAILY_RESET_FAILED, FILE_CLEANUP, PROCESS_DOCUMENT, PROCESS_DOCUMENT_FAILED, SYSTEM_CHECK } from "@/server/queue/queues";
import { deletePendingFiles } from "@/server/repository/file-deletions";
import { failAttempt } from "@/server/repository/processing";
import { RESET_HOUR } from "@/server/domain/workspace";
import type { ObjectStorage } from "@/server/storage/object-storage";
import { runDailyReset } from "@/server/usecase/daily-reset";
import { TIME_ZONE } from "@/shared/time";
import { processDocument, type DocumentReader } from "./process-document";

const SHUTDOWN_TIMEOUT_MS = 30_000;

export type WorkerOptions = { databaseUrl: string; storage: ObjectStorage; read: (db: Database) => DocumentReader; concurrency?: number };
export type WorkerRuntime = { isReady: () => Promise<boolean>; stop: () => Promise<void> };

export async function startWorker(options: WorkerOptions): Promise<WorkerRuntime> {
  const pool = createPool(options.databaseUrl);
  const db = createDatabase(pool);
  const boss = createBoss(pool, "worker");
  const read = options.read(db);
  let running = false;

  // batches hold one job, so every job succeeds or fails on its own
  const single = <T extends object, R>(run: (data: T, signal: AbortSignal) => Promise<R>) => async ([job]: Job<T>[]) => (job ? run(job.data, job.signal) : undefined);

  try {
    await boss.start();
    await boss.work(SYSTEM_CHECK, { pollingIntervalSeconds: 1 }, single(async ({ nonce }: { nonce: string }) => ({ nonce, handled: true })));
    await boss.work(PROCESS_DOCUMENT, { pollingIntervalSeconds: 1, localConcurrency: options.concurrency ?? 1 }, single((job: ProcessDocumentJob, signal) => processDocument(db, read, job, signal)));
    await boss.work(PROCESS_DOCUMENT_FAILED, { pollingIntervalSeconds: 2 }, single(async (job: ProcessDocumentJob) => {
      if (await failAttempt(db, job)) log.warn("document gave up after every retry", { documentId: job.documentId });
    }));
    await boss.work(FILE_CLEANUP, { pollingIntervalSeconds: 5 }, single(() => deletePendingFiles(db, options.storage)));
    await boss.schedule(FILE_CLEANUP, "* * * * *");
    await boss.work(DAILY_RESET_FAILED, { pollingIntervalSeconds: 5 }, single(async () => log.error("daily reset gave up, expired workspaces may remain", null)));
    await boss.work(DAILY_RESET, { pollingIntervalSeconds: 5 }, single((_job: object, signal) => runDailyReset(db, options.storage, { signal })));
    await boss.schedule(DAILY_RESET, `0 ${RESET_HOUR} * * *`, {}, { tz: TIME_ZONE });
    // catches up when no worker ran at the scheduled time
    await boss.send(DAILY_RESET, {});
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
