import { createServer } from "node:http";
import { setTimeout as sleep } from "node:timers/promises";
import { EnvError, getEnv } from "@/server/config/env";
import { quotaLimits } from "@/server/http/limits";
import { log } from "@/server/log";
import { createS3Storage } from "@/server/storage/s3";
import { createProvider } from "./extraction/create-provider";
import { createReader } from "./reader";
import { startWorker, type WorkerOptions, type WorkerRuntime } from "./runtime";
import { createOcr } from "./words/ocr";

const MAX_BACKOFF_MS = 30_000;

async function startWithBackoff(options: WorkerOptions, isStopping: () => boolean): Promise<WorkerRuntime | null> {
  for (let delay = 1_000; !isStopping(); delay = Math.min(delay * 2, MAX_BACKOFF_MS)) {
    try {
      return await startWorker(options);
    } catch (error) {
      log.error("worker could not start, retrying", error, { delayMs: delay });
      await sleep(delay);
    }
  }
  return null;
}

async function main() {
  const env = getEnv();
  const storage = createS3Storage(env);
  const ocr = createOcr();
  const provider = createProvider(env);
  let runtime: WorkerRuntime | null = null;
  let stopping = false;

  const health = createServer((request, response) => {
    if (request.url !== "/ready") {
      response.writeHead(404).end();
      return;
    }
    void (runtime ? runtime.isReady() : Promise.resolve(false)).then((ready) => response.writeHead(ready ? 200 : 503).end(ready ? "ready" : "not ready"));
  });
  health.listen(env.WORKER_HEALTH_PORT);

  const shutdown = async (signal: string) => {
    if (stopping) return;
    stopping = true;
    log.info("worker stopping", { signal });
    try {
      await runtime?.stop();
      await ocr.close();
      process.exit(0);
    } catch (error) {
      log.error("worker did not stop cleanly", error);
      process.exit(1);
    }
  };
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));

  runtime = await startWithBackoff(
    { databaseUrl: env.DATABASE_URL, storage, read: (db) => createReader({ db, storage, ocr, provider, quota: quotaLimits() }) },
    () => stopping,
  );
}

main().catch((error: unknown) => {
  if (error instanceof EnvError) console.error(error.message);
  else log.error("worker crashed", error);
  process.exit(1);
});
