import { describe, expect, it, vi } from "vitest";
import { createUploadQueue, type UploadItem } from "@/features/documents/upload-queue";
import { ApiError } from "@/lib/api-client";
import { MAX_FILE_BYTES, type UploadResult } from "@/shared/documents";

const file = (name: string, size = 10) => ({ name, size }) as File;
const saved = (name: string, existing = false) => ({ document: { id: `id-${name}` }, existing }) as UploadResult;

function setup(send: (file: File) => Promise<UploadResult>) {
  let items: UploadItem[] = [];
  const onSaved = vi.fn();
  const queue = createUploadQueue({ send, onChange: (next) => { items = next; }, onSaved, parallel: 2 });
  return { queue, onSaved, states: () => Object.fromEntries(items.map((item) => [item.name, item.error ? item.error.code : item.state])), items: () => items };
}

describe("upload queue", () => {
  it("sends at most two files at once and reports each result", async () => {
    let running = 0;
    let peak = 0;
    const { queue, states, onSaved } = setup(async ({ name }) => {
      running += 1;
      peak = Math.max(peak, running);
      await new Promise((resolve) => setTimeout(resolve, 5));
      running -= 1;
      return saved(name, name === "c");
    });
    queue.add(["a", "b", "c", "d"].map((name) => file(name)), true);
    await vi.waitFor(() => expect(states()).toEqual({ a: "done", b: "done", c: "existing", d: "done" }));
    expect(peak).toBe(2);
    expect(onSaved).toHaveBeenCalledTimes(4);
  });

  it("keeps staged files until the user starts them", async () => {
    const send = vi.fn(async ({ name }: File) => saved(name));
    const { queue, states } = setup(send);
    queue.add([file("a")], false);
    expect(states()).toEqual({ a: "staged" });
    expect(send).not.toHaveBeenCalled();
    queue.start();
    await vi.waitFor(() => expect(states()).toEqual({ a: "done" }));
  });

  it("continues after one bad file, and never sends an oversized one", async () => {
    const send = vi.fn(async ({ name }: File) => {
      if (name === "bad") throw new ApiError("FILE_CORRUPT");
      return saved(name);
    });
    const { queue, states } = setup(send);
    queue.add([file("big", MAX_FILE_BYTES + 1), file("bad"), file("ok"), file("ok2")], true);
    await vi.waitFor(() => expect(states()).toEqual({ big: "FILE_TOO_LARGE", bad: "FILE_CORRUPT", ok: "done", ok2: "done" }));
    expect(send).toHaveBeenCalledTimes(3);
  });

  it("stops the batch when the quota is used up, and can retry later", async () => {
    let open = false;
    const send = vi.fn(async ({ name }: File) => {
      if (name !== "a" && !open) throw new ApiError("QUOTA_EXCEEDED", { scope: "WORKSPACE" });
      return saved(name);
    });
    const { queue, states, items } = setup(send);
    queue.add(["a", "b", "c", "d", "e"].map((name) => file(name)), true);
    await vi.waitFor(() => expect(Object.values(states()).filter((state) => state === "QUOTA_EXCEEDED")).toHaveLength(4));
    expect(send.mock.calls.length).toBeLessThan(5);
    open = true;
    queue.retry(items().find((item) => item.name === "e")!.id);
    await vi.waitFor(() => expect(states()).toMatchObject({ a: "done", e: "done" }));
  });
});
