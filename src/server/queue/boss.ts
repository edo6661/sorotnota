import { sql } from "drizzle-orm";
import type pg from "pg";
import { fromDrizzle, PgBoss } from "pg-boss";
import type { Transaction } from "@/server/db/client";
import { log } from "@/server/log";
import { QUEUES } from "./queues";

type Role = "setup" | "sender" | "worker";
type QueueDatabase = ReturnType<typeof fromDrizzle>;

// one shared pool, so readiness checks the same connections the queue uses
export function createBoss(pool: pg.Pool, role: Role): PgBoss {
  const db: QueueDatabase = { executeSql: (text, values) => pool.query(text, values) };
  const boss = new PgBoss({
    db,
    schema: "pgboss",
    migrate: role === "setup",
    createSchema: role === "setup",
    supervise: role === "worker",
    schedule: role === "worker",
  });
  boss.on("error", (error) => log.error("queue error", error));
  return boss;
}

export function inTransaction(tx: Transaction): { db: QueueDatabase } {
  return { db: fromDrizzle(tx, sql) };
}

export async function setupQueues(pool: pg.Pool): Promise<void> {
  const boss = createBoss(pool, "setup");
  await boss.start();
  try {
    for (const { name, policy, ...options } of QUEUES) {
      // pg-boss refuses any policy on an existing queue, even the same one
      if (await boss.getQueue(name)) await boss.updateQueue(name, options);
      else await boss.createQueue(name, { ...options, policy });
    }
  } finally {
    await boss.stop({ graceful: false, close: false });
  }
}
