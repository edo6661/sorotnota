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
