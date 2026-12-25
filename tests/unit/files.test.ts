import { describe, expect, it, vi } from "vitest";
import { createGate } from "@/server/files/gate";
import { inspectFile } from "@/server/files/inspect";
import { log } from "@/server/log";
import { cleanFilename } from "@/server/http/multipart";
import { decodeCursor, encodeCursor, parseLimit } from "@/server/http/query";
import { MAX_FILE_BYTES } from "@/shared/documents";
import { makeImage, makePaddedPdf, makePdf, makePdfBomb } from "../support/files";

const code = (value: string) => expect.objectContaining({ code: value });

describe("inspectFile", () => {
  it("accepts PDF, PNG, and JPEG by content", async () => {
    expect(await inspectFile(makePdf(["one", "two"]))).toEqual({ mimeType: "application/pdf", pageCount: 2 });
    expect(await inspectFile(makePdf(["1", "2", "3", "4", "5"]))).toMatchObject({ pageCount: 5 });
    expect(await inspectFile(await makeImage("png"))).toEqual({ mimeType: "image/png", pageCount: 1 });
    expect(await inspectFile(await makeImage("jpeg"))).toEqual({ mimeType: "image/jpeg", pageCount: 1 });
  });

  it("refuses other content, whatever its name was", async () => {
    await expect(inspectFile(new TextEncoder().encode("<html>hello</html>"))).rejects.toEqual(code("UNSUPPORTED_FILE_TYPE"));
    await expect(inspectFile(new TextEncoder().encode("GIF89a..........."))).rejects.toEqual(code("UNSUPPORTED_FILE_TYPE"));
  });

  it("refuses long, protected, damaged, empty, and oversized files", async () => {
    await expect(inspectFile(makePdf(["1", "2", "3", "4", "5", "6"]))).rejects.toEqual(code("TOO_MANY_PAGES"));
    await expect(inspectFile(makePdf(["secret"], { encrypt: true }))).rejects.toEqual(code("FILE_ENCRYPTED"));
    await expect(inspectFile(new TextEncoder().encode("%PDF-1.7 and then nothing useful"))).rejects.toEqual(code("FILE_CORRUPT"));
    for (const format of ["png", "jpeg"] as const) {
      const image = await makeImage(format, 256);
      await expect(inspectFile(image.slice(0, image.length / 2))).rejects.toEqual(code("FILE_CORRUPT"));
    }
    await expect(inspectFile(new Uint8Array())).rejects.toEqual(code("FILE_CORRUPT"));
    await expect(inspectFile(new Uint8Array(MAX_FILE_BYTES + 1))).rejects.toEqual(code("FILE_TOO_LARGE"));
  });
});

describe("a PDF that unpacks to far more than its size", () => {
  it.each([
    ["cross-reference entries", () => makePdfBomb(100)],
    ["one huge buffer", () => makePaddedPdf(900)],
  ])("is refused by a limit, not by a crash: %s", { timeout: 30_000 }, async (_, make) => {
    const warn = vi.spyOn(log, "warn");
    const bomb = make();
    expect(bomb.length).toBeLessThan(1024 * 1024);
    await expect(inspectFile(bomb)).rejects.toEqual(code("FILE_CORRUPT"));
    expect(warn).toHaveBeenCalledWith("PDF refused", expect.objectContaining({ reason: "LIMIT" }));
    warn.mockRestore();
    expect(await inspectFile(makePdf(["next"]))).toMatchObject({ pageCount: 1 });
  });
});

it("refuses work when too much is already waiting", async () => {
  const run = createGate(1, 1, () => new Error("busy"));
  const release = Promise.withResolvers<void>();
  const first = run(() => release.promise);
  const second = run(async () => "second");
  await expect(run(async () => "third")).rejects.toThrow("busy");
  release.resolve();
  await first;
  expect(await second).toBe("second");
  expect(await run(async () => "later")).toBe("later");
});

describe("cleanFilename", () => {
  it.each([
    ["receipt.pdf", "receipt.pdf"],
    ["../../etc/passwd", "passwd"],
    ["C:\\scans\\nota 1.jpg", "nota 1.jpg"],
    ["a\u0000b\u202Efdp.exe", "abfdp.exe"],
    ["  ", "document"],
  ])("%j becomes %j", (name, expected) => {
    expect(cleanFilename(name)).toBe(expected);
  });

  it("shortens long names but keeps the extension", () => {
    const name = cleanFilename(`${"n".repeat(400)}.jpeg`);
    expect(name).toHaveLength(255);
    expect(name.endsWith("n.jpeg")).toBe(true);
  });
});

describe("list parameters", () => {
  it("round-trips a cursor with microseconds", () => {
    const cursor = { createdAt: "2026-12-25 20:11:12.123456+00", id: "0193f7a0-0000-7000-8000-000000000000" };
    expect(decodeCursor(encodeCursor(cursor))).toEqual(cursor);
  });

  it.each(["", "abc", Buffer.from('{"createdAt":"now()","id":"1"}').toString("base64url")])("refuses the cursor %j", (value) => {
    expect(() => decodeCursor(value)).toThrow(expect.objectContaining({ code: "BAD_REQUEST" }));
  });

  it("keeps the limit between 1 and 100", () => {
    expect([parseLimit(null), parseLimit("1"), parseLimit("100")]).toEqual([20, 1, 100]);
    for (const value of ["0", "101", "-1", "1.5", "x", ""]) expect(() => parseLimit(value)).toThrow(expect.objectContaining({ code: "BAD_REQUEST" }));
  });
});
