import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type { PgBoss } from "pg-boss";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { workspaces } from "@/server/db/schema";
import { createBoss, setupQueues } from "@/server/queue/boss";
import { SYSTEM_CHECK } from "@/server/queue/queues";
import { enqueueSystemCheck, waitForSystemCheck } from "@/server/queue/system-check";
import { startWorker, type WorkerRuntime } from "@/worker/runtime";
import { createTestDatabase, type TestDatabase } from "../support/database";

let test: TestDatabase;
let boss: PgBoss;
let worker: WorkerRuntime | undefined;

beforeAll(async () => {
  test = await createTestDatabase();
  boss = createBoss(test.pool, "sender");
  await boss.start();
});
afterAll(async () => {
  await worker?.stop();
  await boss.stop({ graceful: false, close: false });
  await test.drop();
});

const tokenHash = () => randomUUID().replaceAll("-", "").repeat(2);

it("can set up the queues again on every deploy", async () => {
  await expect(setupQueues(test.pool)).resolves.toBeUndefined();
});

it("leaves no job when the transaction rolls back", async () => {
  const hash = tokenHash();
  await expect(
    test.db.transaction(async (tx) => {
      await tx.insert(workspaces).values({ tokenHash: hash, expiresAt: new Date() });
      await enqueueSystemCheck(boss, tx, "rolled-back");
      throw new Error("stop here");
    }),
  ).rejects.toThrow("stop here");
  expect(await boss.findJobs(SYSTEM_CHECK)).toEqual([]);
  expect(await test.db.select().from(workspaces).where(eq(workspaces.tokenHash, hash))).toEqual([]);
});

it("commits the row and its job together, and the worker returns a result", async () => {
  const hash = tokenHash();
  const id = await test.db.transaction(async (tx) => {
    await tx.insert(workspaces).values({ tokenHash: hash, expiresAt: new Date() });
    return enqueueSystemCheck(boss, tx, "committed");
  });
  expect(await test.db.select().from(workspaces).where(eq(workspaces.tokenHash, hash))).toHaveLength(1);

  worker = await startWorker({ databaseUrl: test.url, read: vi.fn(), storage: { put: vi.fn(), get: vi.fn(), delete: vi.fn(), list: async function* () {} } });
  expect(await worker.isReady()).toBe(true);
  await expect(waitForSystemCheck(boss, id, 15_000)).resolves.toEqual({ nonce: "committed", handled: true });
});

it("keeps working after every database connection is cut", async () => {
  const cut = await test.pool.query("select count(pg_terminate_backend(pid)) as n from pg_stat_activity where datname = current_database() and pid <> pg_backend_pid()");
  expect(Number(cut.rows[0].n)).toBeGreaterThan(0);
  const id = await test.db.transaction((tx) => enqueueSystemCheck(boss, tx, "after-cut"));
  await expect(waitForSystemCheck(boss, id, 15_000)).resolves.toEqual({ nonce: "after-cut", handled: true });
  expect(await worker?.isReady()).toBe(true);
});
