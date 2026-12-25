import { afterAll, beforeAll, expect, it } from "vitest";
import * as list from "@/app/api/v1/documents/route";
import * as quota from "@/app/api/v1/quota/route";
import * as workspacesRoute from "@/app/api/v1/workspaces/route";
import { quotaUsage } from "@/server/db/schema";
import { createTestApp, request, type TestApp } from "../support/app";
import { formWith, makePdf } from "../support/files";

let app: TestApp;
beforeAll(async () => {
  app = await createTestApp({ AI_PROVIDER: "off" });
});
afterAll(() => app.close());

it("refuses an upload before any quota is claimed when AI is off", async () => {
  const cookie = (await workspacesRoute.POST(request("/workspaces", { method: "POST" }))).headers.get("set-cookie")!.split(";")[0]!;
  const response = await list.POST(request("/documents", { method: "POST", cookie, body: formWith(makePdf(["x"])) }));
  expect([response.status, (await response.json()).error.code]).toEqual([503, "AI_UNAVAILABLE"]);
  expect(await app.db.select().from(quotaUsage)).toEqual([]);
  expect((await (await quota.GET(request("/quota", { cookie }))).json()).data.uploadsAvailable).toBe(false);
});
