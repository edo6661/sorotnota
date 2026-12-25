import type { Envelope, ErrorCode } from "@/shared/errors";

export type ClientErrorCode = ErrorCode | "NETWORK_ERROR";

export class ApiError extends Error {
  constructor(
    readonly code: ClientErrorCode,
    readonly details: Record<string, unknown> = {},
  ) {
    super(code);
    this.name = "ApiError";
  }
}

export function toApiError(error: unknown): ApiError {
  return error instanceof ApiError ? error : new ApiError("INTERNAL_ERROR");
}

type Options = { method?: "GET" | "POST" | "PATCH" | "DELETE"; json?: unknown; body?: BodyInit; signal?: AbortSignal };

export async function api<T>(path: string, options: Options = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api/v1${path}`, {
      method: options.method ?? "GET",
      headers: options.json === undefined ? undefined : { "Content-Type": "application/json" },
      body: options.json === undefined ? options.body : JSON.stringify(options.json),
      signal: options.signal,
    });
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw new ApiError("NETWORK_ERROR");
  }
  const envelope = (await response.json().catch(() => null)) as Envelope<T> | null;
  // a proxy page or a cut response has no envelope
  if (typeof envelope?.success !== "boolean" || (!envelope.success && !envelope.error)) {
    throw new ApiError(response.status === 413 ? "FILE_TOO_LARGE" : response.status >= 500 ? "SERVICE_UNAVAILABLE" : "INTERNAL_ERROR");
  }
  if (!envelope.success) throw new ApiError(envelope.error.code, envelope.error.details);
  return envelope.data as T;
}
