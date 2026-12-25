export const ERROR_STATUS = {
  BAD_REQUEST: 400,
  WORKSPACE_REQUIRED: 401,
  ORIGIN_NOT_ALLOWED: 403,
  NOT_FOUND: 404,
  REVISION_CONFLICT: 409,
  INVALID_STATUS: 409,
  WARNINGS_NOT_CONFIRMED: 409,
  NOT_APPROVED: 409,
  FILE_TOO_LARGE: 413,
  VALIDATION_FAILED: 422,
  UNSUPPORTED_FILE_TYPE: 422,
  TOO_MANY_PAGES: 422,
  FILE_ENCRYPTED: 422,
  FILE_CORRUPT: 422,
  REQUIRED_FIELDS_MISSING: 422,
  NOTHING_TO_EXPORT: 422,
  QUOTA_EXCEEDED: 429,
  RATE_LIMITED: 429,
  INTERNAL_ERROR: 500,
  AI_UNAVAILABLE: 503,
  SERVICE_UNAVAILABLE: 503,
} as const;

export type ErrorCode = keyof typeof ERROR_STATUS;

export type ErrorBody = { code: ErrorCode; message: string; details?: Record<string, unknown> };

export type Envelope<T> =
  | { success: true; message: string; data: T | null; error: null }
  | { success: false; message: string; data: null; error: ErrorBody };
