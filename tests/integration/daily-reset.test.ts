import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type { PgBoss } from "pg-boss";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { documents, fileDeletions, quotaUsage, samples, workspaces } from "@/server/db/schema";
import { createBoss } from "@/server/queue/boss";
import { deleteExpiredWorkspaces, purgeOldQuota } from "@/server/repository/daily-reset";
import { deleteDocument } from "@/server/repository/documents";
import { claimDocument } from "@/server/repository/processing";
import { finishRun } from "@/server/repository/save-extraction";
import { runDailyReset, sweepOrphans } from "@/server/usecase/daily-reset";
import { openSample } from "@/server/usecase/open-sample";
import { uploadDocument } from "@/server/usecase/upload-document";
import { startWorker } from "@/worker/runtime";
import { createTestDatabase, type TestDatabase } from "../support/database";
import { makePdf } from "../support/files";
import { insertDocumentRow, insertWorkspaceRow } from "../support/records";

const past = () => new Date(Date.now() - 60_000);
const noFiles = { delete: vi.fn(), list: async function* () {} };
let test: TestDatabase;
let boss: PgBoss;
beforeAll(async () => {
  test = await createTestDatabase();
  boss = createBoss(test.pool, "sender");
  await boss.start();
  await test.db.insert(samples).values({ key: "s", documentType: "RECEIPT", currency: "IDR", originalFilename: "a.png", mimeType: "image/png", byteSize: 1, pageCount: 1, sha256: "a".repeat(64), storageKey: "samples/s", position: 1, pages: [], result: { documentType: "RECEIPT", fields: {}, lineItems: [] }, model: "m", promptVersion: "p", wordSource: "OCR" });
});
afterAll(async () => {
  await boss.stop({ graceful: false, close: false });
  await test.drop();
});
beforeEach(async () => {
  await test.db.delete(workspaces);
  await test.db.delete(fileDeletions);
});

const workspaceExists = async (id: string) => (await test.db.select().from(workspaces).where(eq(workspaces.id, id))).length === 1;
const queuedFiles = async () => (await test.db.select().from(fileDeletions)).map((row) => row.storageKey).sort();

// resolves when a statement of another session waits for a lock
async function untilSomeoneWaits() {
  await vi.waitFor(async () => {
    const { rowCount } = await test.pool.query("select 1 from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'");
    expect(rowCount).toBeGreaterThan(0);
  }, { timeout: 5_000, interval: 20 });
}

describe("deleting expired workspaces", () => {
  it("removes every expired one with its files, over several batches, and leaves the others", async () => {
    await test.db.insert(workspaces).values(Array.from({ length: 120 }, () => ({ tokenHash: randomUUID().replaceAll("-", "").repeat(2), expiresAt: past() })));
    const expired = await insertWorkspaceRow(test.db, past());
    const upload = await insertDocumentRow(test.db, { workspaceId: expired.id });
    await insertDocumentRow(test.db, { workspaceId: expired.id, source: "SAMPLE", sampleKey: "s", storageKey: "samples/s" });
    const open = await insertDocumentRow(test.db);
    expect(await deleteExpiredWorkspaces(test.db)).toBe(121);
    expect((await test.db.select().from(workspaces)).map((row) => row.id)).toEqual([open.workspaceId]);
    expect((await test.db.select().from(documents)).map((row) => row.id)).toEqual([open.id]);
    expect(await queuedFiles()).toEqual([upload.storageKey]);
    expect(await deleteExpiredWorkspaces(test.db)).toBe(0);
  });

  it("waits for an upload that is being saved and takes its file along", async () => {
    const { id: workspaceId } = await insertWorkspaceRow(test.db, past());
    let reset: Promise<number> | undefined;
    const row = await test.db.transaction(async (tx) => {
      const [inserted] = await tx.insert(documents).values({ workspaceId, source: "UPLOAD", originalFilename: "a.pdf", mimeType: "application/pdf", byteSize: 1, pageCount: 1, sha256: "b".repeat(64), storageKey: `uploads/${randomUUID()}` }).returning();
      reset = deleteExpiredWorkspaces(test.db);
      await untilSomeoneWaits();
      return inserted!;
    });
    expect(await reset).toBe(1);
    expect(await queuedFiles()).toEqual([row.storageKey]);
  });

  it("makes an upload that comes too late fail cleanly", async () => {
    const { id: workspaceId } = await insertWorkspaceRow(test.db, past());
    const storage = { put: vi.fn(async () => void (await deleteExpiredWorkspaces(test.db))), get: vi.fn(), delete: vi.fn(), list: noFiles.list };
    const upload = uploadDocument({ db: test.db, boss, storage, quota: { WORKSPACE: 9, IP: 9, TOTAL: 9 }, aiEnabled: true }, { workspaceId, ipKey: "c".repeat(64), bytes: makePdf(["late"]), filename: "late.pdf" });
    await expect(upload).rejects.toMatchObject({ code: "WORKSPACE_REQUIRED" });
    expect(storage.delete).toHaveBeenCalledOnce();
    await expect(openSample({ db: test.db, boss }, { workspaceId, sampleKey: "s" })).rejects.toMatchObject({ code: "WORKSPACE_REQUIRED" });
  });

  it("lets a guest who deletes a document at the same moment finish first", async () => {
    const document = await insertDocumentRow(test.db, { workspaceId: (await insertWorkspaceRow(test.db, past())).id });
    let reset: Promise<number> | undefined;
    await test.db.transaction(async (tx) => {
      expect(await deleteDocument(tx, document.workspaceId, document.id)).toBe(true);
      reset = deleteExpiredWorkspaces(test.db);
      await untilSomeoneWaits();
    });
    expect(await reset).toBe(1);
    expect(await queuedFiles()).toEqual([document.storageKey]);
  });

  it("discards the result of a run that was still reading", async () => {
    const document = await insertDocumentRow(test.db, { workspaceId: (await insertWorkspaceRow(test.db, past())).id });
    const { runId } = (await claimDocument(test.db, { documentId: document.id, attempt: 1 }))!;
    await deleteExpiredWorkspaces(test.db);
    const finished = { pages: [], result: { documentType: "RECEIPT" as const, fields: {}, lineItems: [] }, model: "m", promptVersion: "p", wordSource: "OCR" as const, inputTokens: 0, outputTokens: 0, durationMs: 0 };
    expect(await finishRun(test.db, { documentId: document.id, runId }, finished)).toBe(false);
  });

  it("tries a blocked batch three times, then fails and can start again", async () => {
    const { id } = await insertWorkspaceRow(test.db, past());
    const options = { lockTimeoutMs: 50, delays: [10, 10] };
    await test.db.transaction(async (tx) => {
      await tx.select().from(workspaces).where(eq(workspaces.id, id)).for("update");
      const startedAt = performance.now();
      await expect(deleteExpiredWorkspaces(test.db, options)).rejects.toMatchObject({ cause: { code: "55P03" } });
      expect(performance.now() - startedAt).toBeGreaterThan(150);
    });
    expect(await workspaceExists(id)).toBe(true);

    let reset: Promise<number> | undefined;
    await test.db.transaction(async (tx) => {
      await tx.select().from(workspaces).where(eq(workspaces.id, id)).for("update");
      reset = deleteExpiredWorkspaces(test.db, { lockTimeoutMs: 50, delays: [400, 400] });
      reset.catch(() => undefined);
      await new Promise((resolve) => setTimeout(resolve, 200));
    });
    expect(await reset).toBe(1);
  });
});

it("purges quota rows older than seven days and keeps today's", async () => {
  await test.db.insert(quotaUsage).values(["2026-12-18", "2026-12-19", "2026-12-26"].map((day) => ({ day, scope: "TOTAL" as const, scopeKey: "*", used: 5 })));
  // 01:00 on the 26th in Jakarta is still the 25th in UTC
  await purgeOldQuota(test.db, new Date("2026-12-25T18:00:00Z"));
  expect((await test.db.select().from(quotaUsage)).map((row) => row.day).sort()).toEqual(["2026-12-19", "2026-12-26"]);
});

it("sweeps only old uploads that no row knows", async () => {
  const document = await insertDocumentRow(test.db);
  await test.db.insert(fileDeletions).values({ storageKey: "uploads/waiting" });
  const now = new Date();
  const at = (hours: number) => new Date(now.getTime() - hours * 3_600_000);
  const pages = [
    [{ key: document.storageKey, modifiedAt: at(48) }, { key: "uploads/lost", modifiedAt: at(25) }],
    [{ key: "uploads/waiting", modifiedAt: at(48) }, { key: "uploads/new", modifiedAt: at(23) }],
  ];
  const storage = { delete: vi.fn(), list: vi.fn(async function* () { yield* pages; }) };
  expect(await sweepOrphans(test.db, storage, { now })).toBe(1);
  expect(storage.list).toHaveBeenCalledWith("uploads/");
  expect(storage.delete.mock.calls).toEqual([["uploads/lost"]]);
});

it("runs when the worker starts and every night at 03:00 in Jakarta", async () => {
  const { id } = await insertWorkspaceRow(test.db, past());
  const worker = await startWorker({ databaseUrl: test.url, read: () => vi.fn(), storage: { put: vi.fn(), get: vi.fn(), ...noFiles } });
  try {
    await vi.waitFor(async () => expect(await workspaceExists(id)).toBe(false), { timeout: 15_000, interval: 200 });
    expect(await boss.getSchedules("daily-reset")).toMatchObject([{ cron: "0 3 * * *", timezone: "Asia/Jakarta" }]);
  } finally {
    await worker.stop();
  }
});

it("does nothing when nothing expired", async () => {
  expect(await runDailyReset(test.db, noFiles)).toEqual({ workspaces: 0, orphans: 0 });
});
