import { createHash } from "node:crypto";
import { count, eq } from "drizzle-orm";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { documents, quotaUsage, samples } from "@/server/db/schema";
import { ensureBucket, createS3Storage } from "@/server/storage/s3";
import { replaceSamples } from "@/server/repository/samples";
import { seedSamples } from "@/server/usecase/seed-samples";
import type { SampleItem } from "@/shared/documents";
import { processDocument } from "@/worker/process-document";
import { createReader } from "@/worker/reader";
import { createTestApp, request, type TestApp } from "../support/app";
import { TEST_S3 } from "../support/env";

const storage = createS3Storage(TEST_S3);
let test: TestApp;
beforeAll(async () => {
  // samples must work while reading new documents is switched off
  test = await createTestApp({ AI_PROVIDER: "off" });
  await ensureBucket(TEST_S3);
  await seedSamples(test.db, storage);
});
afterAll(() => test.close());

async function newGuest(): Promise<string> {
  const { POST } = await import("@/app/api/v1/workspaces/route");
  return (await POST(request("/workspaces", { method: "POST" }))).headers.get("set-cookie")!.split(";")[0]!;
}

async function open(sampleKey: unknown, options: { cookie?: string; origin?: string } = {}) {
  const { POST } = await import("@/app/api/v1/documents/from-sample/route");
  const response = await POST(request("/documents/from-sample", { method: "POST", json: { sampleKey }, ...options }));
  return { status: response.status, body: await response.json() };
}

async function download(key: string) {
  const { GET } = await import("@/app/api/v1/samples/[key]/file/route");
  return GET(request("/samples/x/file"), { params: Promise.resolve({ key }) });
}

it("lists the gallery in order without internal data", async () => {
  const { GET } = await import("@/app/api/v1/samples/route");
  const { data } = (await (await GET()).json()) as { data: SampleItem[] };
  expect(data.map((sample) => sample.key)).toEqual(["dinner-receipt", "office-invoice", "wrong-total-invoice", "ambiguous-date-invoice", "tax-included-receipt", "missing-date-receipt"]);
  expect(Object.keys(data[0]!)).toEqual(["key", "documentType", "currency", "hasIssues", "originalFilename", "mimeType", "byteSize", "pageCount"]);
});

it("downloads the original file, and nothing for an unknown key", async () => {
  const response = await download("office-invoice");
  expect(response.headers.get("content-disposition")).toContain('attachment; filename="office-invoice.pdf"');
  const [row] = await test.db.select().from(samples).where(eq(samples.key, "office-invoice"));
  expect(createHash("sha256").update(new Uint8Array(await response.arrayBuffer())).digest("hex")).toBe(row!.sha256);
  for (const key of ["missing", "a\0b", "../uploads/x"]) expect((await download(key)).status).toBe(404);
});

it("opens a sample once per workspace, without quota or AI", async () => {
  const cookie = await newGuest();
  // two clicks at once
  const answers = await Promise.all([open("wrong-total-invoice", { cookie }), open("wrong-total-invoice", { cookie })]);
  expect(answers.map((answer) => answer.status).sort()).toEqual([200, 201]);
  const { id } = answers[0]!.body.data.document;
  expect(answers[1]!.body.data.document.id).toBe(id);
  const jobs = await test.pool.query("select 1 from pgboss.job where name = 'process-document' and data->>'documentId' = $1", [id]);
  expect(jobs.rowCount).toBe(1);

  const read = createReader({ db: test.db, storage, ocr: { recognize: vi.fn(), close: vi.fn() }, provider: null, quota: { WORKSPACE: 0, IP: 0, TOTAL: 0 } });
  await processDocument(test.db, read, { documentId: id, attempt: 1 }, new AbortController().signal);
  const { GET } = await import("@/app/api/v1/documents/[id]/route");
  const { data } = await (await GET(request(`/documents/${id}`, { cookie }), { params: Promise.resolve({ id }) })).json();
  expect(data).toMatchObject({ status: "NEEDS_REVIEW", source: "SAMPLE", sampleKey: "wrong-total-invoice", fields: { vendor: "PT Arung Kargo Semesta", total: 212_575_000 } });
  expect(data.flags.map((flag: { code: string }) => flag.code)).toEqual(["TOTAL_MISMATCH"]);
  expect((await test.db.select({ rows: count() }).from(quotaUsage))[0]!.rows).toBe(0);

  const other = await open("wrong-total-invoice", { cookie: await newGuest() });
  expect(other.status).toBe(201);
  expect(other.body.data.document.id).not.toBe(id);
});

it("refuses a missing workspace, an unknown sample, a bad body, and another site", async () => {
  const cookie = await newGuest();
  expect(await open("office-invoice")).toMatchObject({ status: 401, body: { error: { code: "WORKSPACE_REQUIRED" } } });
  expect(await open("nope", { cookie })).toMatchObject({ status: 404 });
  expect(await open("a\0b", { cookie })).toMatchObject({ status: 404 });
  expect(await open(5, { cookie })).toMatchObject({ status: 422 });
  expect(await open("office-invoice", { cookie, origin: "https://evil.example" })).toMatchObject({ status: 403 });
});

it("never shows the words of a changed sample next to the old file", async () => {
  const opened = await open("missing-date-receipt", { cookie: await newGuest() });
  const { id } = opened.body.data.document;
  const [before] = await test.db.select().from(samples).where(eq(samples.key, "missing-date-receipt"));
  await test.db.update(samples).set({ sha256: "f".repeat(64), storageKey: "samples/changed" }).where(eq(samples.key, before!.key));
  const read = createReader({ db: test.db, storage, ocr: { recognize: vi.fn(), close: vi.fn() }, provider: null, quota: { WORKSPACE: 0, IP: 0, TOTAL: 0 } });
  await processDocument(test.db, read, { documentId: id, attempt: 1 }, new AbortController().signal);
  const [row] = await test.db.select().from(documents).where(eq(documents.id, id));
  expect(row).toMatchObject({ status: "FAILED", failureReason: "PROCESSING_ERROR", storageKey: before!.storageKey });
  await test.db.delete(documents).where(eq(documents.id, id));
});

it("can be seeded again, updates by key, and retires a sample only when no guest uses it", async () => {
  await open("dinner-receipt", { cookie: await newGuest() });
  const rows = await test.db.select().from(samples);
  const keep = rows.filter((row) => row.key === "office-invoice").map((row) => ({ ...row, position: 9 }));
  await replaceSamples(test.db, keep);
  const left = await test.db.select({ key: samples.key, position: samples.position }).from(samples);
  expect(left).toContainEqual({ key: "office-invoice", position: 9 });
  expect(left.map((row) => row.key).sort()).toEqual(["dinner-receipt", "office-invoice", "wrong-total-invoice"]);
  expect(await seedSamples(test.db, storage)).toBe(6);
  expect((await test.db.select({ rows: count() }).from(samples))[0]!.rows).toBe(6);
  expect((await test.db.select({ rows: count() }).from(documents))[0]!.rows).toBe(3);
});
