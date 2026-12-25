import { setTimeout as sleep } from "node:timers/promises";
import type { PgBoss } from "pg-boss";
import type { Transaction } from "@/server/db/client";
import { inTransaction } from "./boss";
import { SYSTEM_CHECK } from "./queues";

export async function enqueueSystemCheck(boss: PgBoss, tx: Transaction, nonce: string): Promise<string> {
  const id = await boss.send(SYSTEM_CHECK, { nonce }, inTransaction(tx));
  if (!id) throw new Error("the system check was not queued");
  return id;
}

export async function waitForSystemCheck(boss: PgBoss, id: string, timeoutMs: number): Promise<unknown> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const [job] = await boss.findJobs(SYSTEM_CHECK, { id });
    if (job?.state === "completed") return job.output;
    if (job?.state === "failed") throw new Error("the system check failed");
    await sleep(200);
  }
  throw new Error("the worker did not answer in time");
}
