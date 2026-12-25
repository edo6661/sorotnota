import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as document from "@/app/api/v1/documents/[id]/route";
import * as events from "@/app/api/v1/documents/[id]/events/route";
import * as file from "@/app/api/v1/documents/[id]/file/route";
import * as pages from "@/app/api/v1/documents/[id]/pages/route";
import * as retry from "@/app/api/v1/documents/[id]/retry/route";
import * as list from "@/app/api/v1/documents/route";
import * as quota from "@/app/api/v1/quota/route";
import * as workspacesRoute from "@/app/api/v1/workspaces/route";
import { documents, fileDeletions, quotaUsage, workspaces } from "@/server/db/schema";
import { getBoss } from "@/server/queue/sender";
import { PROCESS_DOCUMENT } from "@/server/queue/queues";
import { getStorage } from "@/server/storage/shared";
import { createTestApp, request, type TestApp } from "../support/app";
import { formWith, makeImage, makePdf } from "../support/files";

let app: TestApp;
beforeAll(async () => {
  app = await createTestApp({ QUOTA_WORKSPACE_PER_DAY: "4", QUOTA_IP_PER_DAY: "6", QUOTA_TOTAL_PER_DAY: "1000", RATE_LIMIT_UPLOADS_PER_MINUTE: "50", RATE_LIMIT_WORKSPACES_PER_HOUR: "1000", AI_PROVIDER: "mock" });
});
afterAll(() => app.close());

let nextAddress = 0;
async function guest() {
  nextAddress += 1;
  const ip = `10.0.0.${nextAddress}`;
  const response = await workspacesRoute.POST(request("/workspaces", { method: "POST", ip }));
  const cookie = response.headers.get("set-cookie")!.split(";")[0]!;
  return { ip, cookie };
}
type Guest = Awaited<ReturnType<typeof guest>>;

const context = (id: string) => ({ params: Promise.resolve({ id }) });
const upload = (who: Partial<Guest>, bytes: Uint8Array<ArrayBuffer>, name?: string) => list.POST(request("/documents", { method: "POST", body: formWith(bytes, name), ...who }));
const errorCode = async (response: Response) => [response.status, (await response.json()).error?.code];
// every object written while `run` works, and whether it is still there
async function objectsAfter(run: () => Promise<void>): Promise<boolean[]> {
  const put = vi.spyOn(getStorage(), "put");
  await run();
  const keys = put.mock.calls.map(([key]) => key);
  put.mockRestore();
  return Promise.all(keys.map(async (key) => (await getStorage().get(key)) !== null));
}
const uniquePdf = () => makePdf([randomUUID()]);
const usage = async (scopeKey: string) => (await app.db.select().from(quotaUsage).where(eq(quotaUsage.scopeKey, scopeKey)))[0]?.used ?? 0;
const jobsFor = async (id: string) => (await (await getBoss()).findJobs<{ documentId: string; attempt: number }>(PROCESS_DOCUMENT)).filter((job) => job.data.documentId === id);
const markFailed = (id: string) => app.db.update(documents).set({ status: "FAILED", failureReason: "PROCESSING_ERROR" }).where(eq(documents.id, id));

async function uploaded(who: Guest, bytes = uniquePdf()): Promise<string> {
  const response = await upload(who, bytes);
  expect(response.status).toBe(201);
  return (await response.json()).data.document.id;
}

describe("upload", () => {
  it("stores the file, one job, and one quota unit in every scope", async () => {
    const who = await guest();
    const bytes = uniquePdf();
    const response = await upload(who, bytes, "../nota\u0000 1.pdf");
    expect(response.status).toBe(201);
    const { data } = await response.json();
    expect(data).toMatchObject({ existing: false, document: { status: "QUEUED", originalFilename: "nota 1.pdf", mimeType: "application/pdf", pageCount: 1, flagCounts: { blocking: 0, warning: 0 } } });
    expect(JSON.stringify(data)).not.toContain("uploads/");

    const [row] = await app.db.select().from(documents).where(eq(documents.id, data.document.id));
    expect(row).toMatchObject({ attempt: 1, reservedAiCalls: 1 });
    expect(await usage(row!.workspaceId)).toBe(1);
    expect(await usage(row!.quotaIpKey!)).toBe(1);
    expect((await jobsFor(row!.id)).map((job) => job.data.attempt)).toEqual([1]);

    const served = await file.GET(request(`/documents/${row!.id}/file`, who), context(row!.id));
    expect(served.status).toBe(200);
    expect(Object.fromEntries(served.headers)).toMatchObject({ "content-type": "application/pdf", "cache-control": "private, no-store", "x-content-type-options": "nosniff" });
    expect(new Uint8Array(await served.arrayBuffer())).toEqual(bytes);
  });

  it("returns the existing document for the same file without charging again", async () => {
    const who = await guest();
    const bytes = await makeImage("png");
    const id = await uploaded(who, bytes);
    const again = await upload(who, bytes, "other-name.png");
    expect(again.status).toBe(200);
    expect((await again.json()).data).toMatchObject({ existing: true, document: { id } });
    const [row] = await app.db.select().from(documents).where(eq(documents.id, id));
    expect(await usage(row!.workspaceId)).toBe(1);
  });

  it("creates one document when the same file arrives twice at once", async () => {
    const who = await guest();
    const bytes = uniquePdf();
    const responses = await Promise.all([upload(who, bytes), upload(who, bytes), upload(who, bytes)]);
    expect(responses.map((response) => response.status).sort()).toEqual([200, 200, 201]);
    const ids = new Set(await Promise.all(responses.map(async (response) => (await response.json()).data.document.id)));
    expect(ids.size).toBe(1);
    const [id] = [...ids];
    const [row] = await app.db.select().from(documents).where(eq(documents.id, id));
    expect(await usage(row!.workspaceId)).toBe(1);
    expect(await jobsFor(id)).toHaveLength(1);
    expect(await getStorage().get(row!.storageKey)).not.toBeNull();
  });

  it("stops at the workspace quota, also for parallel uploads, and saves nothing over it", async () => {
    const who = await guest();
    let responses: Response[] = [];
    const stored = await objectsAfter(async () => {
      responses = await Promise.all(Array.from({ length: 6 }, () => upload(who, uniquePdf())));
    });
    expect(stored.filter(Boolean)).toHaveLength(4);
    expect(responses.map((response) => response.status).sort()).toEqual([201, 201, 201, 201, 429, 429]);
    const body = await responses.find((response) => response.status === 429)!.json();
    expect(body.error).toMatchObject({ code: "QUOTA_EXCEEDED", details: { scope: "WORKSPACE" } });
    expect(new Date(body.error.details.resetsAt).toISOString()).toMatch(/T17:00:00\.000Z$/);
    const listed = await (await list.GET(request("/documents", who))).json();
    expect(listed.data.items).toHaveLength(4);
    const workspaceDocuments = new Set(listed.data.items.map((item: { id: string }) => item.id));
    const jobs = await (await getBoss()).findJobs<{ documentId: string }>(PROCESS_DOCUMENT);
    expect(jobs.filter((job) => workspaceDocuments.has(job.data.documentId))).toHaveLength(4);
    // a job without a document would mean that a refused upload was queued
    const saved = new Set((await app.db.select({ id: documents.id }).from(documents)).map((row) => row.id));
    expect(jobs.every((job) => saved.has(job.data.documentId))).toBe(true);
    expect((await (await quota.GET(request("/quota", who))).json()).data).toMatchObject({ used: 4, limit: 4, uploadsAvailable: false });
  });

  it("limits one address across workspaces without charging the refused workspace", async () => {
    const first = await guest();
    const second = { ...(await guest()), ip: first.ip };
    for (let i = 0; i < 4; i++) await uploaded(first);
    await uploaded(second);
    await uploaded(second);
    const blocked = await upload(second, uniquePdf());
    expect((await blocked.json()).error.details.scope).toBe("IP");
    expect((await (await quota.GET(request("/quota", second))).json()).data.used).toBe(2);
  });

  it.each([
    ["UNSUPPORTED_FILE_TYPE", 422, () => new TextEncoder().encode("plain text")],
    ["TOO_MANY_PAGES", 422, () => makePdf(["1", "2", "3", "4", "5", "6"])],
    ["FILE_TOO_LARGE", 413, () => new Uint8Array(10 * 1024 * 1024 + 1)],
    ["FILE_TOO_LARGE", 413, () => new Uint8Array(12 * 1024 * 1024)],
  ] as const)("refuses %s", async (code, status, bytes) => {
    const who = await guest();
    expect(await errorCode(await upload(who, bytes(), "invoice.pdf"))).toEqual([status, code]);
    expect((await (await quota.GET(request("/quota", who))).json()).data.used).toBe(0);
  });

  it("needs a workspace, the right origin, and a file", async () => {
    expect(await errorCode(await upload({}, uniquePdf()))).toEqual([401, "WORKSPACE_REQUIRED"]);
    const who = await guest();
    expect(await errorCode(await list.POST(request("/documents", { method: "POST", ...who, origin: "https://evil.test", body: formWith(uniquePdf()) })))).toEqual([403, "ORIGIN_NOT_ALLOWED"]);
    expect(await errorCode(await list.POST(request("/documents", { method: "POST", ...who, body: new FormData() })))).toEqual([400, "BAD_REQUEST"]);
    expect(await errorCode(await list.POST(request("/documents", { method: "POST", ...who, json: {} })))).toEqual([400, "BAD_REQUEST"]);
  });

  it("answers 401 and removes the file when the workspace is deleted during the upload", async () => {
    const who = await guest();
    const [workspace] = await app.db.select().from(workspaces).orderBy(sql`created_at desc`).limit(1);
    const lock = await app.pool.connect();
    await lock.query("begin");
    await lock.query("delete from workspaces where id = $1", [workspace!.id]);
    const stored = await objectsAfter(async () => {
      const pending = upload(who, uniquePdf());
      // the insert waits for this lock, so commit only once it is really waiting
      await vi.waitUntil(async () => (await app.pool.query("select 1 from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock'")).rowCount, { timeout: 10_000 });
      await lock.query("commit");
      lock.release();
      expect(await errorCode(await pending)).toEqual([401, "WORKSPACE_REQUIRED"]);
    });
    expect(stored).toEqual([false]);
    expect(await app.db.select().from(documents).where(eq(documents.workspaceId, workspace!.id))).toEqual([]);
  });
});

describe("workspace isolation", () => {
  it("answers 404 on every document endpoint for another guest, a missing cookie, and a malformed id", async () => {
    const owner = await guest();
    const id = await uploaded(owner);
    await markFailed(id);
    const other = await guest();
    for (const who of [other, {}]) {
      for (const response of await Promise.all([
        document.GET(request(`/documents/${id}`, who), context(id)),
        file.GET(request(`/documents/${id}/file`, who), context(id)),
        pages.GET(request(`/documents/${id}/pages`, who), context(id)),
        events.GET(request(`/documents/${id}/events`, who), context(id)),
        retry.POST(request(`/documents/${id}/retry`, { method: "POST", ...who }), context(id)),
        document.DELETE(request(`/documents/${id}`, { method: "DELETE", ...who }), context(id)),
      ])) {
        expect(await errorCode(response)).toEqual([404, "NOT_FOUND"]);
      }
      const listed = await (await list.GET(request("/documents", who))).json();
      expect(listed.data.items).toEqual([]);
    }
    expect(await errorCode(await document.GET(request("/documents/x", owner), context("not-a-uuid")))).toEqual([404, "NOT_FOUND"]);
    expect((await document.GET(request(`/documents/${id}`, owner), context(id))).status).toBe(200);
  });
});

describe("list", () => {
  it("pages without skipping or repeating rows that share a millisecond", async () => {
    const who = await guest();
    await uploaded(who);
    const [row] = await app.db.select().from(documents).orderBy(sql`created_at desc`).limit(1);
    for (let i = 1; i <= 6; i++) {
      await app.db.insert(documents).values({ workspaceId: row!.workspaceId, source: "UPLOAD", originalFilename: `${i}.pdf`, mimeType: "application/pdf", byteSize: 1, pageCount: 1, sha256: String(i).repeat(64), storageKey: `uploads/${randomUUID()}`, createdAt: sql`'2026-01-01 00:00:00.00000${sql.raw(String(i))}+00'::timestamptz` });
    }
    const names: string[] = [];
    let cursor: string | null = null;
    do {
      const query: string = `/documents?limit=2${cursor ? `&cursor=${cursor}` : ""}`;
      const { data } = await (await list.GET(request(query, who))).json();
      names.push(...data.items.map((item: { originalFilename: string }) => item.originalFilename));
      expect(data.counts.QUEUED).toBe(7);
      cursor = data.nextCursor;
    } while (cursor);
    expect(names).toEqual(["document.pdf", "6.pdf", "5.pdf", "4.pdf", "3.pdf", "2.pdf", "1.pdf"]);
  });

  it("filters by status and refuses unknown parameters", async () => {
    const who = await guest();
    const id = await uploaded(who);
    await uploaded(who);
    await markFailed(id);
    const { data } = await (await list.GET(request("/documents?status=FAILED", who))).json();
    expect(data.items.map((item: { id: string }) => item.id)).toEqual([id]);
    expect(data.counts).toMatchObject({ FAILED: 1, QUEUED: 1 });
    const impossible = Buffer.from(JSON.stringify({ createdAt: "2026-99-99 99:99:99+00", id })).toString("base64url");
    for (const query of ["status=nope", "limit=0", "limit=101", "cursor=x", `cursor=${impossible}`]) expect(await errorCode(await list.GET(request(`/documents?${query}`, who)))).toEqual([400, "BAD_REQUEST"]);
  });
});

describe("retry", () => {
  it("charges once and sends one job for two retries at once", async () => {
    const who = await guest();
    const id = await uploaded(who);
    expect(await errorCode(await retry.POST(request(`/documents/${id}/retry`, { method: "POST", ...who }), context(id)))).toEqual([409, "INVALID_STATUS"]);
    await markFailed(id);
    const responses = await Promise.all([1, 2].map(() => retry.POST(request(`/documents/${id}/retry`, { method: "POST", ...who }), context(id))));
    expect(responses.map((response) => response.status).sort()).toEqual([202, 409]);
    const [row] = await app.db.select().from(documents).where(eq(documents.id, id));
    expect(row).toMatchObject({ status: "QUEUED", attempt: 2, failureReason: null, reservedAiCalls: 1 });
    expect(await usage(row!.workspaceId)).toBe(2);
    expect((await jobsFor(id)).map((job) => job.data.attempt).sort()).toEqual([1, 2]);
    const history = await (await events.GET(request(`/documents/${id}/events`, who), context(id))).json();
    expect(history.data.items.map((event: { type: string }) => event.type)).toEqual(["RETRIED"]);
  });

  it("stays failed when the quota is used up", async () => {
    const who = await guest();
    const id = await uploaded(who);
    for (let i = 0; i < 3; i++) await uploaded(who);
    await markFailed(id);
    expect(await errorCode(await retry.POST(request(`/documents/${id}/retry`, { method: "POST", ...who }), context(id)))).toEqual([429, "QUOTA_EXCEEDED"]);
    const [row] = await app.db.select().from(documents).where(eq(documents.id, id));
    expect(row).toMatchObject({ status: "FAILED", attempt: 1 });
  });
});

describe("delete", () => {
  it("removes the row, queues the file, and lets the same file in again", async () => {
    const who = await guest();
    const bytes = uniquePdf();
    const id = await uploaded(who, bytes);
    const [row] = await app.db.select().from(documents).where(eq(documents.id, id));
    const remove = () => document.DELETE(request(`/documents/${id}`, { method: "DELETE", ...who }), context(id));
    const responses = await Promise.all([remove(), remove()]);
    expect(responses.map((response) => response.status).sort()).toEqual([200, 404]);
    expect(await app.db.select().from(fileDeletions).where(eq(fileDeletions.storageKey, row!.storageKey))).toHaveLength(1);
    expect(await uploaded(who, bytes)).not.toBe(id);
  });
});
