import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { createS3Storage } from "@/server/storage/s3";
import { TEST_S3 } from "../support/env";

const storage = createS3Storage(TEST_S3);

it("puts, gets, and deletes an object", async () => {
  const key = `uploads/${randomUUID()}`;
  const bytes = crypto.getRandomValues(new Uint8Array(50_000));
  await storage.put(key, bytes, "application/pdf");

  const stored = await storage.get(key);
  expect(stored?.size).toBe(bytes.byteLength);
  expect(new Uint8Array(await new Response(stored?.body).arrayBuffer())).toEqual(bytes);

  const listed = (await Array.fromAsync(storage.list("uploads/"))).flat().find((object) => object.key === key);
  expect(Math.abs(Date.now() - listed!.modifiedAt.getTime())).toBeLessThan(60_000);
  expect((await Array.fromAsync(storage.list("nothing/"))).flat()).toEqual([]);

  await storage.delete(key);
  expect(await storage.get(key)).toBeNull();
  await expect(storage.delete(key)).resolves.toBeUndefined();
});

it("rejects wrong credentials instead of reporting a missing object", async () => {
  const wrong = createS3Storage({ ...TEST_S3, S3_SECRET_ACCESS_KEY: "wrong" });
  await expect(wrong.get("uploads/missing")).rejects.toThrow();
});
