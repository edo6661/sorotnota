import { ApiError } from "@/lib/api-client";
import type { Envelope } from "@/shared/errors";

export type ExportFormat = "csv" | "json";

// fetched first, because a plain link would replace the page with an error
export async function downloadExport(format: ExportFormat, ids?: string[]): Promise<void> {
  const query = new URLSearchParams({ format, ...(ids ? { ids: ids.join(",") } : {}) });
  let response: Response;
  try {
    response = await fetch(`/api/v1/exports?${query}`);
  } catch {
    throw new ApiError("NETWORK_ERROR");
  }
  if (!response.ok) {
    const envelope = (await response.json().catch(() => null)) as Envelope<never> | null;
    throw envelope?.success === false ? new ApiError(envelope.error.code, envelope.error.details) : new ApiError("SERVICE_UNAVAILABLE");
  }
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = response.headers.get("content-disposition")?.match(/filename="([^"]+)"/)?.[1] ?? `sorotnota.${format}`;
  link.click();
  // the download has to start before the address is released
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
