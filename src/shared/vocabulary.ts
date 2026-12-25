export const DOCUMENT_STATUSES = ["QUEUED", "PROCESSING", "NEEDS_REVIEW", "APPROVED", "REJECTED", "FAILED"] as const;
export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];

export const DOCUMENT_SOURCES = ["UPLOAD", "SAMPLE"] as const;
export type DocumentSource = (typeof DOCUMENT_SOURCES)[number];

export const DOCUMENT_TYPES = ["INVOICE", "RECEIPT"] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];

export const CURRENCIES = ["IDR", "USD"] as const;
export type Currency = (typeof CURRENCIES)[number];

export const MIME_TYPES = ["application/pdf", "image/jpeg", "image/png"] as const;
export type MimeType = (typeof MIME_TYPES)[number];

export const FAILURE_REASONS = ["UNSUPPORTED_DOCUMENT", "UNREADABLE_DOCUMENT", "TOO_MUCH_CONTENT", "AI_UNAVAILABLE", "QUOTA_EXCEEDED", "PROCESSING_ERROR"] as const;
export type FailureReason = (typeof FAILURE_REASONS)[number];

export const WORD_SOURCES = ["PDF_TEXT", "OCR", "MIXED"] as const;
export type WordSource = (typeof WORD_SOURCES)[number];

export const EVENT_TYPES = ["EXTRACTED", "FAILED", "RETRIED", "EDITED", "APPROVED", "REJECTED", "REOPENED"] as const;
export type EventType = (typeof EVENT_TYPES)[number];

export const QUOTA_SCOPES = ["WORKSPACE", "IP", "TOTAL"] as const;
export type QuotaScope = (typeof QUOTA_SCOPES)[number];
