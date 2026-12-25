import { describe, expect, it, vi } from "vitest";
import { createWorkspaceClient } from "@/features/workspace/workspace-client";
import { ApiError } from "@/lib/api-client";

const passthrough = <T,>(run: () => Promise<T>) => run();

function setup(open: () => Promise<unknown>) {
  const spy = vi.fn(open);
  const onRenew = vi.fn();
  return { open: spy, onRenew, client: createWorkspaceClient({ open: spy, lock: passthrough, onRenew }) };
}

describe("ensure", () => {
  it("sends one request for parallel calls", async () => {
    const { client, open } = setup(async () => undefined);
    await Promise.all([client.ensure(), client.ensure(), client.ensure()]);
    await client.ensure();
    expect(open).toHaveBeenCalledTimes(1);
  });

  it("rejects every caller on failure, and the next call tries again", async () => {
    const { client, open } = setup(async () => undefined);
    open.mockRejectedValueOnce(new ApiError("RATE_LIMITED"));
    const results = await Promise.allSettled([client.ensure(), client.ensure()]);
    expect(results.map((result) => result.status)).toEqual(["rejected", "rejected"]);
    await expect(client.ensure()).resolves.toBeUndefined();
    expect(open).toHaveBeenCalledTimes(2);
  });
});

describe("withWorkspace", () => {
  it("sends nothing when the workspace cannot be opened", async () => {
    const { client } = setup(() => Promise.reject(new ApiError("NETWORK_ERROR")));
    const request = vi.fn(async () => "done");
    await expect(client.withWorkspace(request)).rejects.toMatchObject({ code: "NETWORK_ERROR" });
    expect(request).not.toHaveBeenCalled();
  });

  it("renews once for several expired requests and repeats each once", async () => {
    const { client, open, onRenew } = setup(async () => undefined);
    const requests = [1, 2, 3].map((value) => vi.fn().mockRejectedValueOnce(new ApiError("WORKSPACE_REQUIRED")).mockResolvedValue(value));
    await expect(Promise.all(requests.map((request) => client.withWorkspace(request)))).resolves.toEqual([1, 2, 3]);
    expect(open).toHaveBeenCalledTimes(2);
    expect(onRenew).toHaveBeenCalledTimes(1);
    for (const request of requests) expect(request).toHaveBeenCalledTimes(2);
  });

  it("shows a second 401 as an error", async () => {
    const { client, open } = setup(async () => undefined);
    const request = vi.fn().mockRejectedValue(new ApiError("WORKSPACE_REQUIRED"));
    await expect(client.withWorkspace(request)).rejects.toMatchObject({ code: "WORKSPACE_REQUIRED" });
    expect(request).toHaveBeenCalledTimes(2);
    expect(open).toHaveBeenCalledTimes(2);
  });

  it("does not repeat other errors", async () => {
    const { client } = setup(async () => undefined);
    const request = vi.fn().mockRejectedValue(new ApiError("QUOTA_EXCEEDED"));
    await expect(client.withWorkspace(request)).rejects.toMatchObject({ code: "QUOTA_EXCEEDED" });
    expect(request).toHaveBeenCalledTimes(1);
  });
});
