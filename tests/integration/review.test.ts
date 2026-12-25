import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as approve from "@/app/api/v1/documents/[id]/approve/route";
import * as reject from "@/app/api/v1/documents/[id]/reject/route";
import * as reopen from "@/app/api/v1/documents/[id]/reopen/route";
import * as document from "@/app/api/v1/documents/[id]/route";
import * as workspacesRoute from "@/app/api/v1/workspaces/route";
import { documentEvents, documentPages, documents, lineItems, workspaces } from "@/server/db/schema";
import type { DocumentDetail } from "@/shared/documents";
import type { FieldSource } from "@/shared/extraction";
import { createTestApp, request, type TestApp } from "../support/app";
import { insertDocumentRow } from "../support/records";

let app: TestApp;
beforeAll(async () => {
  app = await createTestApp({ RATE_LIMIT_WORKSPACES_PER_HOUR: "1000", RATE_LIMIT_MUTATIONS_PER_MINUTE: "10" });
});
afterAll(() => app.close());

let nextAddress = 0;
const freshIp = () => `10.1.0.${(nextAddress += 1)}`;
async function guest() {
  const known = new Set((await app.db.select({ id: workspaces.id }).from(workspaces)).map(({ id }) => id));
  const response = await workspacesRoute.POST(request("/workspaces", { method: "POST", ip: freshIp() }));
  const created = (await app.db.select({ id: workspaces.id }).from(workspaces)).find(({ id }) => !known.has(id))!;
  return { cookie: response.headers.get("set-cookie")!.split(";")[0]!, workspaceId: created.id };
}
type Guest = Awaited<ReturnType<typeof guest>>;

const found = (...wordIds: number[]): FieldSource => ({ origin: "AI", wordIds, grounded: true, candidates: [] });
const LINES = [randomUUID(), randomUUID()] as const;

// 2 lines of 100 and 200, subtotal 300, tax 30, total 330: nothing to flag
async function reviewable(who: Guest, values: Partial<typeof documents.$inferInsert> = {}): Promise<string> {
  const row = await insertDocumentRow(app.db, {
    workspaceId: who.workspaceId, status: "NEEDS_REVIEW", revision: 1, vendor: "Toko Maju", documentNumber: randomUUID(), issueDate: "2026-12-01", currency: "IDR",
    subtotalMinor: 30_000, taxMinor: 3_000, totalMinor: 33_000, fieldSources: { vendor: found(0), total: found(1) }, ...values,
  });
  await app.db.insert(documentPages).values({ documentId: row.id, pageNumber: 1, width: 100, height: 100, words: ["TOKO", "330", "500"].map((text, id) => ({ id, text, x: 0, y: id * 100, w: 100, h: 50 })) });
  await app.db.insert(lineItems).values([
    { documentId: row.id, id: LINES[0], position: 0, extractionIndex: 0, description: "Kopi", quantity: "1.500", unitPriceMinor: 10_000, lineTotalMinor: 10_000 },
    { documentId: row.id, id: LINES[1], position: 1, extractionIndex: 1, description: "Teh", quantity: "1", unitPriceMinor: 20_000, lineTotalMinor: 20_000 },
  ]);
  return row.id;
}

const ACTIONS = { approve, reject, reopen };
type Action = keyof typeof ACTIONS;
const context = (id: string) => ({ params: Promise.resolve({ id }) });
type Answer = { status: number; data: DocumentDetail; code?: string; details?: { paths?: string[]; flags?: unknown[]; revision?: number; status?: string } };
async function answer(response: Response): Promise<Answer> {
  const body = await response.json();
  return { status: response.status, data: body.data, code: body.error?.code, details: body.error?.details };
}
const get = async (who: Guest, id: string) => answer(await document.GET(request(`/documents/${id}`, { cookie: who.cookie }), context(id)));
const patch = async (who: Guest, id: string, json: unknown) => answer(await document.PATCH(request(`/documents/${id}`, { method: "PATCH", cookie: who.cookie, ip: freshIp(), json }), context(id)));
const act = async (who: Guest, id: string, action: Action, json: object) => answer(await ACTIONS[action].POST(request(`/documents/${id}/${action}`, { method: "POST", cookie: who.cookie, ip: freshIp(), json }), context(id)));
const eventsOf = (id: string) => app.db.select().from(documentEvents).where(eq(documentEvents.documentId, id)).orderBy(documentEvents.id);
const stored = async (id: string) => (await app.db.select().from(documents).where(eq(documents.id, id)))[0]!;

describe("edit", () => {
  it("saves values, sources, lines, and history as one new revision", async () => {
    const who = await guest();
    const id = await reviewable(who);
    const added = randomUUID();
    const { status, data } = await patch(who, id, { revision: 1, fields: { total: { value: 50_000, wordIds: [2] } }, lineItems: [{ id: LINES[1] }, { id: added, description: { value: "Roti" }, lineTotal: { value: -500 } }] });
    expect(status).toBe(200);
    expect(data).toMatchObject({ revision: 2, fields: { vendor: "Toko Maju", total: 50_000 }, sources: { vendor: found(0), total: { origin: "USER", wordIds: [2], grounded: null } } });
    expect(data.lineItems.map((line) => [line.id, line.description, line.extractionIndex])).toEqual([[LINES[1], "Teh", 1], [added, "Roti", null]]);
    expect(data.flags.map((flag) => flag.code)).toEqual(["TOTAL_MISMATCH", "LINES_MISMATCH"]);
    expect((await get(who, id)).data).toEqual(data);
    const [event] = await eventsOf(id);
    expect(event).toMatchObject({ type: "EDITED", revision: 2 });
    expect((event!.details.changes as { path: string }[]).map(({ path }) => path)).toEqual(["total", `lineItems.${added}`, `lineItems.${LINES[0]}`]);
  });

  it("does not count a repeated save as a change", async () => {
    const who = await guest();
    const id = await reviewable(who);
    const same = await patch(who, id, { revision: 1, fields: { vendor: { value: "Toko Maju" } }, lineItems: [{ id: LINES[0], quantity: { value: "1.5" } }, { id: LINES[1] }] });
    expect([same.status, same.data.revision, (await eventsOf(id)).length]).toEqual([200, 1, 0]);
  });

  it("lets only one of two edits of the same revision through", async () => {
    const who = await guest();
    const id = await reviewable(who);
    const answers = await Promise.all([700, 800].map((value) => patch(who, id, { revision: 1, fields: { total: { value } } })));
    expect(answers.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(answers.find(({ status }) => status === 409)).toMatchObject({ code: "REVISION_CONFLICT", details: { revision: 2 } });
    expect((await stored(id)).totalMinor).toBe(answers.find(({ status }) => status === 200)!.data.fields.total);
    expect(await eventsOf(id)).toHaveLength(1);
  });

  it("refuses bad input and changes nothing", async () => {
    const who = await guest();
    const id = await reviewable(who);
    expect(await patch(who, id, { revision: 1, fields: { total: { value: 1, wordIds: [99] }, vendor: { value: "x" } } })).toMatchObject({ status: 422, code: "VALIDATION_FAILED", details: { paths: ["total"] } });
    expect(await patch(who, id, { revision: 1, lineItems: [{ id: LINES[0], quantity: { value: "2", wordIds: [99] } }] })).toMatchObject({ status: 422, details: { paths: [`lineItems.${LINES[0]}.quantity`] } });
    expect(await patch(who, id, { revision: 1, lineItems: [{ id: LINES[0], quantity: { value: "1.2345" } }] })).toMatchObject({ status: 422, details: { paths: [`lineItems.${LINES[0]}.quantity`] } });
    expect(await patch(who, id, { revision: 1, fields: { total: { value: 1, origin: "AI" } } })).toMatchObject({ status: 422 });
    const raw = async (body: string) => answer(await document.PATCH(request(`/documents/${id}`, { method: "PATCH", cookie: who.cookie, ip: freshIp(), body }), context(id)));
    expect(await raw("{")).toMatchObject({ status: 400, code: "BAD_REQUEST" });
    expect(await raw(JSON.stringify({ revision: 1, padding: "x".repeat(1024 * 1024) }))).toMatchObject({ status: 400, code: "BAD_REQUEST" });
    expect(await stored(id)).toMatchObject({ revision: 1, totalMinor: 33_000, vendor: "Toko Maju" });
  });
});

describe("approve", () => {
  it("approves a clean document once", async () => {
    const who = await guest();
    const id = await reviewable(who);
    const answers = await Promise.all([1, 2].map(() => act(who, id, "approve", { revision: 1, confirmedWarnings: [] })));
    expect(answers.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(answers.find(({ status }) => status === 409)).toMatchObject({ code: "INVALID_STATUS", details: { status: "APPROVED" } });
    expect(await eventsOf(id)).toMatchObject([{ type: "APPROVED", revision: 2, details: { confirmedWarnings: [] } }]);
  });

  it("never approves missing required values, whatever is confirmed", async () => {
    const who = await guest();
    const id = await reviewable(who, { vendor: null, totalMinor: null });
    expect(await act(who, id, "approve", { revision: 1, confirmedWarnings: [{ code: "MISSING_REQUIRED", path: "vendor" }] })).toMatchObject({ status: 422, code: "REQUIRED_FIELDS_MISSING", details: { paths: ["vendor", "total"] } });
    expect((await stored(id)).status).toBe("NEEDS_REVIEW");
  });

  it("needs every current warning confirmed, and records them", async () => {
    const who = await guest();
    const id = await reviewable(who, { totalMinor: 1, fieldSources: { vendor: { origin: "AI", wordIds: [], grounded: false, candidates: [] } } });
    const mismatch = { code: "TOTAL_MISMATCH", path: "total" };
    const ungrounded = { code: "UNGROUNDED", path: "vendor" };
    const partly = await act(who, id, "approve", { revision: 1, confirmedWarnings: [mismatch, { code: "UNGROUNDED", path: "total" }] });
    expect(partly).toMatchObject({ status: 409, code: "WARNINGS_NOT_CONFIRMED", details: { flags: [mismatch, ungrounded] } });
    expect((await act(who, id, "approve", { revision: 1, confirmedWarnings: [mismatch, ungrounded, { code: "LINES_MISMATCH", path: "subtotal" }] })).data).toMatchObject({ status: "APPROVED", revision: 2 });
    expect(await eventsOf(id)).toMatchObject([{ details: { confirmedWarnings: [mismatch, ungrounded] } }]);
  });

  it("sees a duplicate that appeared after the page was opened", async () => {
    const who = await guest();
    const id = await reviewable(who, { documentNumber: "INV-7" });
    await reviewable(who, { documentNumber: "inv 7", vendor: "TOKO MAJU." });
    expect(await act(who, id, "approve", { revision: 1, confirmedWarnings: [] })).toMatchObject({ status: 409, details: { flags: [{ code: "POSSIBLE_DUPLICATE", path: null }] } });
  });

  it("never approves values that changed at the same moment", async () => {
    const who = await guest();
    for (let round = 0; round < 5; round += 1) {
      const id = await reviewable(who);
      const [edited, approved] = await Promise.all([patch(who, id, { revision: 1, fields: { total: { value: 5 } } }), act(who, id, "approve", { revision: 1, confirmedWarnings: [] })]);
      expect([edited.status, approved.status].sort()).toEqual([200, 409]);
      expect(await stored(id)).toMatchObject(edited.status === 200 ? { status: "NEEDS_REVIEW", totalMinor: 5 } : { status: "APPROVED", totalMinor: 33_000 });
    }
  });
});

describe("status rules", () => {
  it("allows only the listed changes", async () => {
    const who = await guest();
    const allowed: Record<string, string[]> = { NEEDS_REVIEW: ["edit", "approve", "reject"], APPROVED: ["reopen"], REJECTED: ["reopen"], QUEUED: [], PROCESSING: [], FAILED: [] };
    for (const [status, actions] of Object.entries(allowed)) {
      for (const action of ["edit", "approve", "reject", "reopen"] as const) {
        const id = await reviewable(who, { status: status as DocumentDetail["status"], runId: status === "PROCESSING" ? randomUUID() : null, failureReason: status === "FAILED" ? "PROCESSING_ERROR" : null });
        const result = action === "edit" ? await patch(who, id, { revision: 1, fields: { total: { value: 1 } } }) : await act(who, id, action, { revision: 1, ...(action === "approve" ? { confirmedWarnings: [] } : {}) });
        if (actions.includes(action)) expect(result.status, `${status} ${action}`).toBe(200);
        else {
          expect(result, `${status} ${action}`).toMatchObject({ status: 409, code: "INVALID_STATUS", details: { status } });
          expect(await stored(id)).toMatchObject({ status, revision: 1, totalMinor: 33_000 });
        }
      }
    }
  });

  it("keeps values when a decision is taken back", async () => {
    const who = await guest();
    const id = await reviewable(who);
    expect((await act(who, id, "reject", { revision: 1 })).data).toMatchObject({ status: "REJECTED", revision: 2 });
    expect(await act(who, id, "reopen", { revision: 1 })).toMatchObject({ status: 409, code: "REVISION_CONFLICT" });
    expect((await act(who, id, "reopen", { revision: 2 })).data).toMatchObject({ status: "NEEDS_REVIEW", revision: 3, fields: { total: 33_000 } });
    expect((await eventsOf(id)).map(({ type }) => type)).toEqual(["REJECTED", "REOPENED"]);
  });
});

describe("access", () => {
  it("hides documents of other guests and refuses foreign origins", async () => {
    const [owner, other] = [await guest(), await guest()];
    const id = await reviewable(owner);
    expect(await patch(other, id, { revision: 1, fields: { total: { value: 1 } } })).toMatchObject({ status: 404 });
    expect(await act(other, id, "approve", { revision: 1, confirmedWarnings: [] })).toMatchObject({ status: 404 });
    for (const action of ["reject", "reopen"] as const) expect(await act(other, id, action, { revision: 1 })).toMatchObject({ status: 404 });
    const foreign = await ACTIONS.approve.POST(request(`/documents/${id}/approve`, { method: "POST", cookie: owner.cookie, origin: "https://elsewhere.example", json: { revision: 1, confirmedWarnings: [] } }), context(id));
    expect(foreign.status).toBe(403);
    expect(await stored(id)).toMatchObject({ status: "NEEDS_REVIEW", revision: 1 });
  });

  it("answers an oversized pile of errors quickly", async () => {
    const who = await guest();
    const wordIds = Array(500).fill(-1);
    const lineItemsWithErrors = Array.from({ length: 170 }, () => ({ id: randomUUID(), description: { value: null, wordIds }, quantity: { value: null, wordIds }, unitPrice: { value: null, wordIds }, lineTotal: { value: null } }));
    const started = performance.now();
    expect(await patch(who, randomUUID(), { revision: 1, lineItems: lineItemsWithErrors })).toMatchObject({ status: 422, code: "VALIDATION_FAILED" });
    // this took 20 seconds before errors were bounded
    expect(performance.now() - started).toBeLessThan(2_000);
  });

  it("leaves nothing behind when a document is deleted during an edit", async () => {
    const who = await guest();
    for (let round = 0; round < 5; round += 1) {
      const id = await reviewable(who);
      const remove = document.DELETE(request(`/documents/${id}`, { method: "DELETE", cookie: who.cookie, ip: freshIp() }), context(id));
      const [edited, removed] = await Promise.all([patch(who, id, { revision: 1, lineItems: [{ id: LINES[1] }] }), remove]);
      expect([200, 404]).toContain(edited.status);
      expect(removed.status).toBe(200);
      expect(await app.db.select().from(lineItems).where(eq(lineItems.documentId, id))).toEqual([]);
    }
  });

  it("limits how often one client can save", async () => {
    const who = await guest();
    const id = await reviewable(who);
    const ip = freshIp();
    const save = () => document.PATCH(request(`/documents/${id}`, { method: "PATCH", cookie: who.cookie, ip, json: { revision: 1 } }), context(id));
    const statuses: number[] = [];
    for (let count = 0; count < 11; count += 1) statuses.push((await save()).status);
    expect(statuses).toEqual([...Array(10).fill(200), 429]);
    // every decision counts in the same window
    for (const [action, route] of Object.entries(ACTIONS)) {
      const response = await route.POST(request(`/documents/${id}/${action}`, { method: "POST", cookie: who.cookie, ip, json: { revision: 1, confirmedWarnings: [] } }), context(id));
      expect(response.status, action).toBe(429);
    }
  });
});
