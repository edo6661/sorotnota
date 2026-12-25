import { ERROR_STATUS, type Envelope } from "@/shared/errors";
import { log } from "@/server/log";
import { AppError } from "./app-error";

const NO_STORE = { "Cache-Control": "private, no-store" };

export function ok<T>(data: T | null, init: { status?: number; message?: string; headers?: Record<string, string> } = {}): Response {
  const body: Envelope<T> = { success: true, message: init.message ?? "OK", data, error: null };
  return Response.json(body, { status: init.status ?? 200, headers: { ...NO_STORE, ...init.headers } });
}

export function fail(error: AppError): Response {
  const body: Envelope<never> = {
    success: false,
    message: error.message,
    data: null,
    error: { code: error.code, message: error.message, ...(error.details ? { details: error.details } : {}) },
  };
  const retryAfter = error.details?.retryAfterSeconds;
  return Response.json(body, {
    status: ERROR_STATUS[error.code],
    headers: { ...NO_STORE, ...(typeof retryAfter === "number" ? { "Retry-After": String(retryAfter) } : {}) },
  });
}

type FileInit = { contentType: string; filename: string; size?: number; disposition: "inline" | "attachment" };

export function fileResponse(body: BodyInit, init: FileInit): Response {
  const ascii = init.filename.replace(/[^\x20-\x7e]|["\\%]/g, "_");
  const encoded = encodeURIComponent(init.filename).replace(/['()*]/g, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`);
  return new Response(body, {
    headers: {
      ...NO_STORE,
      "Content-Type": init.contentType,
      "Content-Disposition": `${init.disposition}; filename="${ascii}"; filename*=UTF-8''${encoded}`,
      "X-Content-Type-Options": "nosniff",
      ...(init.size === undefined ? {} : { "Content-Length": String(init.size) }),
    },
  });
}

export function handle<A extends unknown[]>(handler: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await handler(...args);
    } catch (error) {
      if (error instanceof AppError) return fail(error);
      log.error("request failed", error);
      return fail(new AppError("INTERNAL_ERROR", "Something failed on our side."));
    }
  };
}
