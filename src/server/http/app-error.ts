import type { ErrorCode } from "@/shared/errors";

// message is public; keep internal detail in the log instead
export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "AppError";
  }
}
