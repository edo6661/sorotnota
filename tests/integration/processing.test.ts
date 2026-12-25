import { eq } from "drizzle-orm";
import type { PgBoss } from "pg-boss";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { documentEvents, documents, fileDeletions } from "@/server/db/schema";
import { createBoss } from "@/server/queue/boss";
import { sendProcessDocument } from "@/server/queue/process-document";
import { PROCESS_DOCUMENT_FAILED } from "@/server/queue/queues";
import { deletePendingFiles } from "@/server/repository/file-deletions";
import { claimDocument, failAttempt, failRun } from "@/server/repository/processing";
import { DocumentFailure, processDocument, type DocumentReader } from "@/worker/process-document";
import { startWorker, type WorkerRuntime } from "@/worker/runtime";
import { createTestDatabase, type TestDatabase } from "../support/database";
import { insertDocumentRow } from "../support/records";

let test: TestDatabase;
beforeAll(async () => {
  test = await createTestDatabase();
});
afterAll(() => test.drop());

const load = async (id: string) => (await test.db.select().from(documents).where(eq(documents.id, id)))[0];
const eventsOf = async (id: string) => (await test.db.select().from(documentEvents).where(eq(documentEvents.documentId, id))).map((event) => event.type);
const signal = new AbortController().signal;

describe("claiming", () => {
  it("locks out the older run when a job is delivered again", async () => {
    const { id } = await insertDocumentRow(test.db);
    const first = (await claimDocument(test.db, { documentId: id, attempt: 1 }))!;
    const second = (await claimDocument(test.db, { documentId: id, attempt: 1 }))!;
    expect(second.runId).not.toBe(first.runId);
    expect(await failRun(test.db, { documentId: id, runId: first.runId }, "AI_UNAVAILABLE")).toBe(false);
    expect(await load(id)).toMatchObject({ status: "PROCESSING", runId: second.runId });
    expect(await failRun(test.db, { documentId: id, runId: second.runId }, "UNREADABLE_DOCUMENT")).toBe(true);
    expect(await load(id)).toMatchObject({ status: "FAILED", failureReason: "UNREADABLE_DOCUMENT", runId: null });
    expect(await eventsOf(id)).toEqual(["FAILED"]);
  });

  it("ignores jobs of an old attempt and of finished or deleted documents", async () => {
    const retried = await insertDocumentRow(test.db, { attempt: 2 });
    const finished = await insertDocumentRow(test.db, { status: "NEEDS_REVIEW" });
    expect(await claimDocument(test.db, { documentId: retried.id, attempt: 1 })).toBeNull();
    expect(await claimDocument(test.db, { documentId: finished.id, attempt: 1 })).toBeNull();
    expect(await failAttempt(test.db, { documentId: retried.id, attempt: 1 })).toBe(false);
    expect(await failAttempt(test.db, { documentId: finished.id, attempt: 1 })).toBe(false);
    const read = vi.fn<DocumentReader>();
    await processDocument(test.db, read, { documentId: finished.id, attempt: 1 }, signal);
    await processDocument(test.db, read, { documentId: "0193f7a0-0000-7000-8000-000000000000", attempt: 1 }, signal);
    expect(read).not.toHaveBeenCalled();
  });

  it("stores an expected failure, and lets the queue retry an unexpected one", async () => {
    const expected = await insertDocumentRow(test.db);
    await processDocument(test.db, () => Promise.reject(new DocumentFailure("TOO_MUCH_CONTENT")), { documentId: expected.id, attempt: 1 }, signal);
    expect(await load(expected.id)).toMatchObject({ status: "FAILED", failureReason: "TOO_MUCH_CONTENT" });
    const unexpected = await insertDocumentRow(test.db);
    await expect(processDocument(test.db, () => Promise.reject(new Error("storage down")), { documentId: unexpected.id, attempt: 1 }, signal)).rejects.toThrow("storage down");
    expect(await load(unexpected.id)).toMatchObject({ status: "PROCESSING" });
  });
});

describe("file cleanup", () => {
  it("keeps a failed deletion for the next run and does not let it block others", async () => {
    await test.db.insert(fileDeletions).values([{ storageKey: "uploads/bad" }, { storageKey: "uploads/good" }]);
    const storage = { delete: vi.fn(async (key: string) => { if (key === "uploads/bad") throw new Error("storage down"); }) };
    expect(await deletePendingFiles(test.db, storage)).toEqual({ deleted: 1, failed: 1 });
    expect(await test.db.select().from(fileDeletions)).toMatchObject([{ storageKey: "uploads/bad", attempts: 1 }]);
    storage.delete.mockResolvedValue(undefined);
    expect(await deletePendingFiles(test.db, storage)).toEqual({ deleted: 1, failed: 0 });
    expect(await test.db.select().from(fileDeletions)).toEqual([]);
  });
});

describe("running worker", () => {
  let boss: PgBoss;
  let worker: WorkerRuntime;
  const read = vi.fn<DocumentReader>(async () => { throw new DocumentFailure("UNREADABLE_DOCUMENT"); });
  beforeAll(async () => {
    boss = createBoss(test.pool, "sender");
    await boss.start();
    worker = await startWorker({ databaseUrl: test.url, read: () => read, storage: { put: vi.fn(), get: vi.fn(), delete: vi.fn(), list: async function* () {} } });
  });
  afterAll(async () => {
    await worker.stop();
    await boss.stop({ graceful: false, close: false });
  });

  it("processes a queued document", async () => {
    const row = await insertDocumentRow(test.db);
    await test.db.transaction((tx) => sendProcessDocument(boss, tx, { documentId: row.id, attempt: 1 }));
    await vi.waitFor(async () => expect(await load(row.id)).toMatchObject({ status: "FAILED", failureReason: "UNREADABLE_DOCUMENT" }), { timeout: 15_000, interval: 200 });
  });

  it("marks a document as failed when its job reaches the dead-letter queue", async () => {
    const row = await insertDocumentRow(test.db);
    await boss.send(PROCESS_DOCUMENT_FAILED, { documentId: row.id, attempt: 1 });
    await vi.waitFor(async () => expect(await load(row.id)).toMatchObject({ status: "FAILED", failureReason: "PROCESSING_ERROR" }), { timeout: 15_000, interval: 200 });
  });
});
