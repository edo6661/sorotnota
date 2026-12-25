import { ApiError, toApiError } from "@/lib/api-client";
import { MAX_FILE_BYTES, type UploadResult } from "@/shared/documents";

export type UploadItem = {
  id: number;
  name: string;
  size: number;
  state: "staged" | "waiting" | "uploading" | "done" | "existing" | "failed";
  error?: ApiError;
  documentId?: string;
};

type Options = { send: (file: File) => Promise<UploadResult>; onChange: (items: UploadItem[]) => void; onSaved: () => void; parallel?: number };

// every one of these will fail for the remaining files as well
const STOPS_THE_BATCH = new Set(["QUOTA_EXCEEDED", "RATE_LIMITED", "AI_UNAVAILABLE"]);

export function createUploadQueue({ send, onChange, onSaved, parallel = 3 }: Options) {
  let items: UploadItem[] = [];
  let nextId = 1;
  let active = 0;
  const files = new Map<number, File>();

  const update = (id: number, patch: Partial<UploadItem>) => {
    items = items.map((item) => (item.id === id ? { ...item, ...patch } : item));
    onChange(items);
  };

  function pump() {
    while (active < parallel) {
      const next = items.find((item) => item.state === "waiting");
      if (!next) return;
      active += 1;
      update(next.id, { state: "uploading" });
      void run(next.id).finally(() => {
        active -= 1;
        pump();
      });
    }
  }

  async function run(id: number) {
    const file = files.get(id);
    if (!file) return;
    try {
      const { document, existing } = await send(file);
      files.delete(id);
      update(id, { state: existing ? "existing" : "done", documentId: document.id });
      onSaved();
    } catch (cause) {
      const error = toApiError(cause);
      update(id, { state: "failed", error });
      if (!STOPS_THE_BATCH.has(error.code)) return;
      // files already sent keep going; the rest would only repeat the same answer
      for (const item of items) if (item.state === "waiting") update(item.id, { state: "failed", error });
    }
  }

  return {
    add(added: File[], start: boolean) {
      const created = added.map((file): UploadItem => {
        const id = nextId++;
        const base = { id, name: file.name, size: file.size };
        if (file.size > MAX_FILE_BYTES) return { ...base, state: "failed", error: new ApiError("FILE_TOO_LARGE") };
        files.set(id, file);
        return { ...base, state: start ? "waiting" : "staged" };
      });
      items = [...items, ...created];
      onChange(items);
      pump();
    },
    start() {
      items = items.map((item) => (item.state === "staged" ? { ...item, state: "waiting" } : item));
      onChange(items);
      pump();
    },
    retry(id: number) {
      if (!files.has(id)) return;
      update(id, { state: "waiting", error: undefined });
      pump();
    },
    canRetry: (id: number) => files.has(id),
    clearFinished() {
      items = items.filter((item) => item.state === "waiting" || item.state === "uploading");
      for (const id of files.keys()) if (!items.some((item) => item.id === id)) files.delete(id);
      onChange(items);
    },
  };
}
