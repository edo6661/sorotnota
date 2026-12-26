import { randomUUID } from "node:crypto";
import { asc, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { documentEvents, documentPages, documents, extractions, lineItems, quotaUsage, samples } from "@/server/db/schema";
import { claimDocument } from "@/server/repository/processing";
import { payForCall } from "@/server/repository/pay-for-call";
import { finishRun } from "@/server/repository/save-extraction";
import type { ObjectStorage } from "@/server/storage/object-storage";
import type { AiExtraction } from "@/worker/extraction/schema";
import type { ExtractionProvider } from "@/worker/extraction/provider";
import { processDocument } from "@/worker/process-document";
import { createReader } from "@/worker/reader";
import type { Ocr } from "@/worker/words/ocr";
import { createTestDatabase, type TestDatabase } from "../support/database";
import { aiAnswer, none } from "../support/extraction";
import { makePdf } from "../support/files";
import { insertDocumentRow } from "../support/records";

let test: TestDatabase;
beforeAll(async () => {
  test = await createTestDatabase();
});
afterAll(() => test.drop());

const PDF = makePdf(["TOKO MAJU 17/08/2026 Kopi Rp 30.000 TOTAL Rp 30.000 thanks"]);
const VALID = aiAnswer({
  vendor: { value: "Toko Maju", wordIds: [0, 1] },
  issueDate: { value: "2026-08-17", wordIds: [2] },
  currency: { value: "IDR", wordIds: [4] },
  total: { value: "30000.00", wordIds: [8] },
  lineItems: [{ description: { value: "Kopi", wordIds: [3] }, quantity: none(), unitPrice: none(), lineTotal: { value: "31000", wordIds: [5] } }],
});
const signal = new AbortController().signal;
const ocr: Ocr = { recognize: () => Promise.reject(new Error("no OCR expected")), close: async () => undefined };
const storageWith = (bytes: Uint8Array<ArrayBuffer>): ObjectStorage => ({ put: vi.fn(), delete: vi.fn(), get: async () => ({ body: new Blob([bytes]).stream(), size: bytes.length }) }) as unknown as ObjectStorage;
const LIMITS = { WORKSPACE: 10, IP: 1_000, TOTAL: 1_000 };

function run(document: { id: string }, extract: ExtractionProvider["extract"] | null, options: { bytes?: Uint8Array<ArrayBuffer>; quota?: typeof LIMITS; signal?: AbortSignal } = {}) {
  const provider = extract && { model: "test-model", extract };
  const read = createReader({ db: test.db, storage: storageWith(options.bytes ?? PDF), ocr, provider, quota: options.quota ?? LIMITS, delays: [0, 0] });
  return processDocument(test.db, read, { documentId: document.id, attempt: 1 }, options.signal ?? signal);
}
const answer = (data: unknown) => async () => ({ data, inputTokens: 100, outputTokens: 50 });
const load = async (id: string) => (await test.db.select().from(documents).where(eq(documents.id, id)))[0];
const upload = () => insertDocumentRow(test.db, { reservedAiCalls: 1, quotaIpKey: randomUUID() });
const used = async (workspaceId: string) => (await test.db.select().from(quotaUsage).where(eq(quotaUsage.scopeKey, workspaceId)))[0]?.used ?? 0;
const saved = async (id: string) => ({
  pages: await test.db.select().from(documentPages).where(eq(documentPages.documentId, id)),
  extraction: (await test.db.select().from(extractions).where(eq(extractions.documentId, id)))[0],
  lines: await test.db.select().from(lineItems).where(eq(lineItems.documentId, id)).orderBy(asc(lineItems.position)),
  events: (await test.db.select().from(documentEvents).where(eq(documentEvents.documentId, id))).map((event) => event.type),
});

describe("a finished run", () => {
  it("saves values, sources, lines, words, and the original answer together", async () => {
    const document = await upload();
    await run(document, answer(VALID));
    expect(await load(document.id)).toMatchObject({ status: "NEEDS_REVIEW", runId: null, revision: 1, reservedAiCalls: 0, vendor: "Toko Maju", issueDate: "2026-08-17", currency: "IDR", totalMinor: 3_000_000, taxIncluded: false, documentType: "RECEIPT" });
    const { pages, extraction, lines, events } = await saved(document.id);
    expect(pages[0]!.words[8]).toMatchObject({ id: 8, text: "30.000" });
    expect(extraction).toMatchObject({ model: "test-model", wordSource: "PDF_TEXT", inputTokens: 100, outputTokens: 50 });
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ position: 0, extractionIndex: 0, description: "Kopi", lineTotalMinor: 3_100_000, fieldSources: { lineTotal: { origin: "AI", grounded: false, wordIds: [] } } });
    expect(events).toEqual(["EXTRACTED"]);
    // the unit reserved by the upload paid for the only call
    expect(await used(document.workspaceId)).toBe(0);
  });

  it("is discarded when the document was deleted or taken over in the meantime", async () => {
    const deleted = await upload();
    await run(deleted, async () => {
      await test.db.delete(documents).where(eq(documents.id, deleted.id));
      return answer(VALID)();
    });
    expect(await load(deleted.id)).toBeUndefined();

    const taken = await upload();
    let newer: string | undefined;
    await run(taken, async () => {
      newer = (await claimDocument(test.db, { documentId: taken.id, attempt: 1 }))!.runId;
      return answer(VALID)();
    });
    expect(await load(taken.id)).toMatchObject({ status: "PROCESSING", runId: newer, vendor: null });
    expect(await saved(taken.id)).toMatchObject({ pages: [], extraction: undefined, lines: [], events: [] });
  });
});

it("saves nothing when one part cannot be saved", async () => {
  const document = await upload();
  const { runId } = (await claimDocument(test.db, { documentId: document.id, attempt: 1 }))!;
  const page = { pageNumber: 1, width: 1, height: 1, words: [] };
  const result = { documentType: "RECEIPT" as const, fields: {}, lineItems: [] };
  // the same page twice breaks the primary key after the document row was updated
  await expect(finishRun(test.db, { documentId: document.id, runId }, { pages: [page, page], result, model: "m", promptVersion: "p", wordSource: "OCR", inputTokens: 0, outputTokens: 0, durationMs: 0 })).rejects.toThrow();
  expect(await load(document.id)).toMatchObject({ status: "PROCESSING", runId, revision: 0 });
});

describe("AI failures", () => {
  it("pays for every call and stops after three", async () => {
    const document = await upload();
    const extract = vi.fn(answer({ ...VALID, status: "APPROVED" }));
    await run(document, extract);
    expect(extract).toHaveBeenCalledTimes(3);
    expect(await load(document.id)).toMatchObject({ status: "FAILED", failureReason: "AI_UNAVAILABLE", vendor: null });
    expect(await used(document.workspaceId)).toBe(2);
  });

  it("recovers from one bad answer", async () => {
    const document = await upload();
    const extract = vi.fn(answer(VALID)).mockRejectedValueOnce(Object.assign(new Error("overloaded"), { status: 503 }));
    await run(document, extract);
    expect(await load(document.id)).toMatchObject({ status: "NEEDS_REVIEW" });
    expect(await used(document.workspaceId)).toBe(1);
  });

  it("does not repeat a refused request", async () => {
    const extract = vi.fn(() => Promise.reject(Object.assign(new Error("bad key"), { status: 403 })));
    const document = await upload();
    await run(document, extract);
    expect(extract).toHaveBeenCalledTimes(1);
    expect(await load(document.id)).toMatchObject({ failureReason: "AI_UNAVAILABLE" });
  });

  it("makes no further call when the quota is used up", async () => {
    const document = await upload();
    const extract = vi.fn(answer(null));
    await run(document, extract, { quota: { ...LIMITS, WORKSPACE: 1 } });
    // the reserved call and one more
    expect(extract).toHaveBeenCalledTimes(2);
    expect(await load(document.id)).toMatchObject({ status: "FAILED", failureReason: "QUOTA_EXCEEDED" });
  });

  it("stops before the next call when another run took over", async () => {
    const document = await upload();
    const extract = vi.fn(async () => {
      await claimDocument(test.db, { documentId: document.id, attempt: 1 });
      return answer(null)();
    });
    await run(document, extract);
    expect(extract).toHaveBeenCalledTimes(1);
    expect(await load(document.id)).toMatchObject({ status: "PROCESSING" });
    expect(await used(document.workspaceId)).toBe(0);
  });

  it("makes no further call after the job was cancelled", async () => {
    const document = await upload();
    const cancelled = new AbortController();
    const extract = vi.fn(async (_: unknown, __: unknown, callSignal: AbortSignal) => {
      cancelled.abort(new Error("shutting down"));
      callSignal.throwIfAborted();
      return answer(null)();
    });
    await expect(run(document, extract, { signal: cancelled.signal })).rejects.toThrow("shutting down");
    expect(extract).toHaveBeenCalledTimes(1);
  });

  it("charges nothing for a run that lost its document", async () => {
    const document = await upload();
    const old = (await claimDocument(test.db, { documentId: document.id, attempt: 1 }))!;
    await claimDocument(test.db, { documentId: document.id, attempt: 1 });
    expect(await payForCall(test.db, LIMITS, { documentId: document.id, runId: old.runId })).toBe(false);
    expect(await load(document.id)).toMatchObject({ reservedAiCalls: 1 });
  });
});

describe("refused content", () => {
  it.each([
    ["UNSUPPORTED_DOCUMENT", aiAnswer({ documentType: "OTHER" })],
    ["TOO_MUCH_CONTENT", aiAnswer({ lineItems: Array.from({ length: 201 }, (): AiExtraction["lineItems"][number] => ({ description: none(), quantity: none(), unitPrice: none(), lineTotal: none() })) })],
  ])("ends as %s after one call", async (reason, data) => {
    const document = await upload();
    const extract = vi.fn(answer(data));
    await run(document, extract);
    expect(extract).toHaveBeenCalledTimes(1);
    expect(await load(document.id)).toMatchObject({ status: "FAILED", failureReason: reason });
    expect(await saved(document.id)).toMatchObject({ pages: [], extraction: undefined });
  });

  it("refuses more than 6000 words before any AI call", async () => {
    const document = await upload();
    const extract = vi.fn(answer(VALID));
    // 601 lines of ten words, all inside the page
    await run(document, extract, { bytes: makePdf(["a b c d e f g h i j) Tj 0 -1 Td (".repeat(601)]) });
    expect(extract).not.toHaveBeenCalled();
    expect(await load(document.id)).toMatchObject({ failureReason: "TOO_MUCH_CONTENT", reservedAiCalls: 1 });
  });

  it("reports missing AI as unavailable", async () => {
    const document = await upload();
    await run(document, null);
    expect(await load(document.id)).toMatchObject({ failureReason: "AI_UNAVAILABLE" });
  });
});

it("opens a sample from its stored result without AI or quota", async () => {
  const page = { pageNumber: 1, width: 600, height: 800, words: [{ id: 0, text: "Toko", x: 0, y: 0, w: 100, h: 100 }] };
  const key = `sample-${randomUUID().slice(0, 8)}`;
  const vendor = { raw: "Toko", value: "Toko", wordIds: [0], grounded: true, candidates: [] };
  await test.db.insert(samples).values({ key, documentType: "RECEIPT", currency: "IDR", originalFilename: "a.png", mimeType: "image/png", byteSize: 1, pageCount: 1, sha256: "a".repeat(64), storageKey: `samples/${key}`, position: 1, pages: [page], result: { documentType: "RECEIPT", fields: { vendor }, lineItems: [] }, model: "stored-model", promptVersion: "p1", wordSource: "OCR" });
  const document = await insertDocumentRow(test.db, { source: "SAMPLE", sampleKey: key, sha256: "a".repeat(64), storageKey: `samples/${key}` });
  const extract = vi.fn(answer(VALID));
  await run(document, extract);
  expect(extract).not.toHaveBeenCalled();
  expect(await load(document.id)).toMatchObject({ status: "NEEDS_REVIEW", vendor: "Toko" });
  expect((await saved(document.id)).extraction).toMatchObject({ model: "stored-model", wordSource: "OCR", inputTokens: 0 });
});
