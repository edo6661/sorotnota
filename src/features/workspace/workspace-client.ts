import { api, ApiError } from "@/lib/api-client";

type Dependencies = {
  open: () => Promise<unknown>;
  // serializes browser tabs, so the second tab already sends the new cookie
  lock: <T>(run: () => Promise<T>) => Promise<T>;
  onRenew: () => void;
};

export function createWorkspaceClient({ open, lock, onRenew }: Dependencies) {
  let current: Promise<void> | null = null;
  let generation = 0;

  function ensure(): Promise<void> {
    if (current) return current;
    const pending: Promise<void> = lock(open).then(
      () => undefined,
      (error: unknown) => {
        if (current === pending) current = null;
        throw error;
      },
    );
    current = pending;
    return pending;
  }

  async function withWorkspace<T>(request: () => Promise<T>): Promise<T> {
    await ensure();
    const usedGeneration = generation;
    try {
      return await request();
    } catch (error) {
      if (!(error instanceof ApiError) || error.code !== "WORKSPACE_REQUIRED") throw error;
    }
    // the first failed request renews; the others wait for the same promise
    if (usedGeneration === generation) {
      generation += 1;
      current = null;
      onRenew();
    }
    await ensure();
    return request();
  }

  return { ensure, withWorkspace };
}

const CHANNEL = "sorotnota-workspace";
const listeners = new Set<() => void>();
let tabs: BroadcastChannel | null = null;

export function onWorkspaceRenewed(listener: () => void): () => void {
  listeners.add(listener);
  if (typeof BroadcastChannel !== "undefined") tabs ??= new BroadcastChannel(CHANNEL);
  tabs?.addEventListener("message", listener);
  return () => {
    listeners.delete(listener);
    tabs?.removeEventListener("message", listener);
  };
}

export const workspaceClient = createWorkspaceClient({
  open: () => api("/workspaces", { method: "POST" }),
  // navigator.locks needs a secure context, which plain http on a LAN address lacks
  lock: (run) => (typeof navigator !== "undefined" && navigator.locks ? navigator.locks.request(CHANNEL, run) : run()),
  onRenew() {
    for (const listener of listeners) listener();
    if (typeof BroadcastChannel === "undefined") return;
    // a channel never hears itself, so the shared one reaches the other tabs only
    tabs ??= new BroadcastChannel(CHANNEL);
    tabs.postMessage("renewed");
  },
});
