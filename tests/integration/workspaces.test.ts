import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { POST } from "@/app/api/v1/workspaces/route";
import { documents, workspaces } from "@/server/db/schema";
import { hashToken } from "@/server/domain/workspace";
import { ok, handle } from "@/server/http/respond";
import { notFound, requireWorkspace, requireWorkspaceOr404 } from "@/server/http/session";
import { findDocument } from "@/server/repository/documents";
import { findActiveWorkspace } from "@/server/repository/workspaces";
import { createTestApp, request, type TestApp } from "../support/app";

let app: TestApp;
beforeAll(async () => {
  app = await createTestApp({ RATE_LIMIT_WORKSPACES_PER_HOUR: "3" });
});
afterAll(() => app.close());

const open = (options: Parameters<typeof request>[1] = {}) => POST(request("/workspaces", { method: "POST", ip: randomIp(), ...options }));
const randomIp = () => `198.51.100.${Math.floor(Math.random() * 250)}`;
const cookieOf = (response: Response) => response.headers.get("set-cookie")!.split(";")[0]!;
const countRows = async () => (await app.db.select().from(workspaces)).length;

describe("POST /workspaces", () => {
  it("creates a workspace and stores only the token hash", async () => {
    const response = await open();
    expect(response.status).toBe(201);
    const header = response.headers.get("set-cookie")!;
    expect(header).toMatch(/^sn_workspace=[\w-]{43}; Path=\/; Expires=.+; HttpOnly; SameSite=Lax$/);
    const token = cookieOf(response).split("=")[1]!;
    const body = await response.json();
    expect(Object.keys(body.data)).toEqual(["expiresAt"]);
    expect(JSON.stringify(body)).not.toContain(token);
    const row = (await app.db.select().from(workspaces)).find((workspace) => workspace.tokenHash === hashToken(token));
    expect(row?.expiresAt.toISOString()).toBe(body.data.expiresAt);
  });

  it("returns the same workspace for a valid cookie, without a new row or cookie", async () => {
    const first = await open();
    const rows = await countRows();
    const again = await open({ cookie: cookieOf(first) });
    expect(again.status).toBe(200);
    expect(again.headers.get("set-cookie")).toBeNull();
    expect((await again.json()).data).toEqual((await first.json()).data);
    expect(await countRows()).toBe(rows);
  });

  it("replaces a forged or expired cookie", async () => {
    const forged = await open({ cookie: `sn_workspace=${"A".repeat(43)}` });
    expect(forged.status).toBe(201);
    const expired = "B".repeat(43);
    await app.db.insert(workspaces).values({ tokenHash: hashToken(expired), expiresAt: new Date(Date.now() - 1_000) });
    expect(await findActiveWorkspace(app.db, hashToken(expired))).toBeNull();
    const renewed = await open({ cookie: `sn_workspace=${expired}` });
    expect(renewed.status).toBe(201);
    expect(cookieOf(renewed)).not.toContain(expired);
  });

  it("limits new workspaces per address, but never a valid cookie", async () => {
    const ip = "203.0.113.50";
    const first = await open({ ip });
    await open({ ip });
    await open({ ip });
    for (let i = 0; i < 5; i++) expect((await open({ ip, cookie: cookieOf(first) })).status).toBe(200);
    const blocked = await open({ ip });
    expect(blocked.status).toBe(429);
    const { error } = await blocked.json();
    expect(error.code).toBe("RATE_LIMITED");
    expect(blocked.headers.get("retry-after")).toBe(String(error.details.retryAfterSeconds));
    expect((await open({ ip: "203.0.113.51" })).status).toBe(201);
  });

  it.each([["https://evil.test"], [null], ["null"]])("rejects the origin %s", async (origin) => {
    const rows = await countRows();
    const response = await open({ origin });
    expect(response.status).toBe(403);
    expect((await response.json()).error.code).toBe("ORIGIN_NOT_ALLOWED");
    expect(await countRows()).toBe(rows);
  });
});

describe("guest isolation", () => {
  const read = (id: string) => handle(async (incoming: Request) => {
    const workspace = await requireWorkspaceOr404(incoming);
    const document = await findDocument(app.db, workspace.id, id);
    if (!document) throw notFound();
    return ok({ id: document.id });
  });
  const upload = handle(async (incoming: Request) => ok({ expiresAt: (await requireWorkspace(incoming)).expiresAt }));
  const expiredToken = "E".repeat(43);
  let cookieA: string;
  let cookieB: string;
  let documentId: string;

  beforeAll(async () => {
    [cookieA, cookieB] = [cookieOf(await open()), cookieOf(await open())];
    const guestA = await findActiveWorkspace(app.db, hashToken(cookieA.split("=")[1]!));
    const [expired] = await app.db.insert(workspaces).values({ tokenHash: hashToken(expiredToken), expiresAt: new Date(Date.now() - 1_000) }).returning();
    const document = (workspaceId: string) => ({ workspaceId, source: "UPLOAD" as const, originalFilename: "a.pdf", mimeType: "application/pdf" as const, byteSize: 1, pageCount: 1, sha256: "e".repeat(64), storageKey: `uploads/${randomUUID()}` });
    const [own] = await app.db.insert(documents).values([document(guestA!.id), document(expired!.id)]).returning();
    documentId = own!.id;
  });

  it("shows a document to its owner only", async () => {
    const owner = await read(documentId)(request("/documents/x", { cookie: cookieA }));
    expect(owner.status).toBe(200);
    expect((await owner.json()).data.id).toBe(documentId);
    for (const cookie of [cookieB, undefined, `sn_workspace=${"A".repeat(43)}`]) {
      const response = await read(documentId)(request("/documents/x", { cookie }));
      expect(response.status).toBe(404);
      expect((await response.json()).error.code).toBe("NOT_FOUND");
    }
  });

  it("closes an expired workspace even for its own document", async () => {
    const [document] = (await app.db.select().from(documents)).filter((row) => row.id !== documentId);
    expect((await read(document!.id)(request("/documents/x", { cookie: `sn_workspace=${expiredToken}` }))).status).toBe(404);
  });

  it("asks for a workspace before an upload", async () => {
    expect((await upload(request("/documents", { cookie: cookieA }))).status).toBe(200);
    for (const cookie of [undefined, `sn_workspace=${expiredToken}`]) {
      const response = await upload(request("/documents", { cookie }));
      expect(response.status).toBe(401);
      expect((await response.json()).error.code).toBe("WORKSPACE_REQUIRED");
    }
  });
});
