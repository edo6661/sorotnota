import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET } from "@/app/api/v1/exports/route";
import * as workspacesRoute from "@/app/api/v1/workspaces/route";
import { hashToken } from "@/server/domain/workspace";
import { lineItems, workspaces } from "@/server/db/schema";
import { eq } from "drizzle-orm";
import { createTestApp, request, type TestApp } from "../support/app";
import { insertDocumentRow } from "../support/records";

let app: TestApp;
beforeAll(async () => {
  app = await createTestApp({ RATE_LIMIT_EXPORTS_PER_MINUTE: "3" });
});
afterAll(() => app.close());

let nextAddress = 0;
const freshIp = () => `10.2.0.${(nextAddress += 1)}`;
async function guest() {
  const response = await workspacesRoute.POST(request("/workspaces", { method: "POST", ip: freshIp() }));
  const cookie = response.headers.get("set-cookie")!.split(";")[0]!;
  const [row] = await app.db.select().from(workspaces).where(eq(workspaces.tokenHash, hashToken(cookie.split("=")[1]!)));
  return { cookie, workspaceId: row!.id };
}
type Guest = Awaited<ReturnType<typeof guest>>;
async function insert(who: Guest, vendor: string, status: "APPROVED" | "NEEDS_REVIEW" = "APPROVED"): Promise<string> {
  const { id } = await insertDocumentRow(app.db, { workspaceId: who.workspaceId, status, vendor, issueDate: "2026-12-01", currency: "IDR", totalMinor: 100, revision: 2 });
  await app.db.insert(lineItems).values([1, 0].map((position) => ({ documentId: id, id: randomUUID(), position, description: `Barang ${position}`, quantity: "2.500", lineTotalMinor: 50 })));
  return id;
}
const get = (query: string, cookie?: string, ip = freshIp()) => GET(request(`/exports?${query}`, { cookie, ip }));
const codeOf = async (response: Response) => [response.status, (await response.json()).error.code];

describe("GET /exports", () => {
  it("exports approved documents of this guest only, lines in order", async () => {
    const [who, other] = [await guest(), await guest()];
    await insert(who, "Toko Élan");
    await insert(who, "Belum", "NEEDS_REVIEW");
    await insert(other, "Rahasia");
    const csv = await get("format=csv", who.cookie);
    expect(csv.status).toBe(200);
    expect(csv.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(csv.headers.get("content-disposition")).toMatch(/^attachment; filename="sorotnota-\d{4}-\d\d-\d\d\.csv"/);
    const bytes = new Uint8Array(await csv.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const rows = new TextDecoder().decode(bytes).trimEnd().split("\r\n");
    expect(rows.slice(1).map((row) => [row.split(",")[3], row.split(",").slice(14, 17).join()])).toEqual([["Toko Élan", "1,Barang 0,2.5"], ["Toko Élan", "2,Barang 1,2.5"]]);
    const json = await (await get("format=json", who.cookie)).json();
    expect(json.documents.map((item: { vendor: string }) => item.vendor)).toEqual(["Toko Élan"]);
  });

  it("exports exactly the requested documents, or says why not", async () => {
    const [who, other] = [await guest(), await guest()];
    const [first, , open, foreign] = [await insert(who, "A"), await insert(who, "B"), await insert(who, "C", "NEEDS_REVIEW"), await insert(other, "D")];
    expect((await (await get(`format=json&ids=${first},${first.toUpperCase()}`, who.cookie)).json()).documents).toHaveLength(1);
    expect(await codeOf(await get(`format=csv&ids=${first},${open}`, who.cookie))).toEqual([409, "NOT_APPROVED"]);
    expect(await codeOf(await get(`format=csv&ids=${first},${foreign}`, who.cookie))).toEqual([404, "NOT_FOUND"]);
    expect(await codeOf(await get(`format=csv&ids=${first}`))).toEqual([404, "NOT_FOUND"]);
  });

  it("refuses an empty export and bad queries", async () => {
    const who = await guest();
    expect(await codeOf(await get("format=csv", who.cookie))).toEqual([422, "NOTHING_TO_EXPORT"]);
    expect(await codeOf(await get("format=csv"))).toEqual([422, "NOTHING_TO_EXPORT"]);
    const tooMany = Array.from({ length: 101 }, () => randomUUID()).join();
    for (const query of ["", "format=xml", "format=csv&ids=", "format=csv&ids=abc", `format=csv&ids=${tooMany}`]) expect(await codeOf(await get(query, who.cookie)), query.slice(0, 40)).toEqual([400, "BAD_REQUEST"]);
  });

  it("limits exports per client", async () => {
    const ip = freshIp();
    const statuses: number[] = [];
    for (let count = 0; count < 4; count += 1) statuses.push((await get("format=csv", undefined, ip)).status);
    expect(statuses).toEqual([422, 422, 422, 429]);
  });
});
