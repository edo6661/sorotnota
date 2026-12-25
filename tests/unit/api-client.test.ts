import { afterEach, expect, it, vi } from "vitest";
import { api } from "@/lib/api-client";

afterEach(() => vi.unstubAllGlobals());

it.each([
  [502, "<html>", "SERVICE_UNAVAILABLE"],
  [500, "null", "SERVICE_UNAVAILABLE"],
  [413, '{"message":"too big"}', "FILE_TOO_LARGE"],
  [404, '{"success":false,"error":{"code":"NOT_FOUND","message":"x"}}', "NOT_FOUND"],
])("maps status %i with body %s to %s", async (status, body, code) => {
  vi.stubGlobal("fetch", async () => new Response(body, { status }));
  await expect(api("/documents")).rejects.toMatchObject({ name: "ApiError", code });
});
