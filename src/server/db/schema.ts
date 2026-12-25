import { sql, type SQL } from "drizzle-orm";
import { bigint, boolean, char, check, date, index, integer, jsonb, numeric, pgTable, primaryKey, real, smallint, text, timestamp, uniqueIndex, unique, uuid, varchar, type AnyPgColumn } from "drizzle-orm/pg-core";
import type { ExtractionResult, FieldSources, SamplePage, Word } from "@/shared/extraction";
import { CURRENCIES, DOCUMENT_SOURCES, DOCUMENT_STATUSES, DOCUMENT_TYPES, EVENT_TYPES, FAILURE_REASONS, MIME_TYPES, QUOTA_SCOPES, WORD_SOURCES } from "@/shared/vocabulary";

const MAX_MINOR = "10000000000000";

const oneOf = (column: AnyPgColumn, values: readonly string[]): SQL => sql`${column} in (${sql.raw(values.map((value) => `'${value}'`).join(", "))})`;
const notBlank = (column: AnyPgColumn): SQL => sql`${column} ~ '\\S'`;
const headerAmount = (column: AnyPgColumn): SQL => sql`${column} between 0 and ${sql.raw(MAX_MINOR)}`;
const lineAmount = (column: AnyPgColumn): SQL => sql`${column} between -${sql.raw(MAX_MINOR)} and ${sql.raw(MAX_MINOR)}`;

const id = () => uuid().primaryKey().default(sql`uuidv7()`);
const createdAt = () => timestamp({ withTimezone: true }).notNull().defaultNow();
const minor = () => bigint({ mode: "number" });

export const workspaces = pgTable(
  "workspaces",
  {
    id: id(),
    tokenHash: char({ length: 64 }).notNull(),
    createdAt: createdAt(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
  },
  (t) => [unique("workspaces_token_hash_uq").on(t.tokenHash), index("workspaces_expires_at_idx").on(t.expiresAt)],
);

export const samples = pgTable(
  "samples",
  {
    key: varchar({ length: 64 }).primaryKey(),
    position: smallint().notNull(),
    documentType: text({ enum: DOCUMENT_TYPES }).notNull(),
    currency: text({ enum: CURRENCIES }).notNull(),
    hasIssues: boolean().notNull().default(false),
    originalFilename: varchar({ length: 255 }).notNull(),
    mimeType: text({ enum: MIME_TYPES }).notNull(),
    byteSize: integer().notNull(),
    pageCount: smallint().notNull(),
    sha256: char({ length: 64 }).notNull(),
    storageKey: varchar({ length: 255 }).notNull(),
    pages: jsonb().$type<SamplePage[]>().notNull(),
    result: jsonb().$type<ExtractionResult>().notNull(),
    model: varchar({ length: 64 }).notNull(),
    promptVersion: varchar({ length: 64 }).notNull(),
    wordSource: text({ enum: WORD_SOURCES }).notNull(),
  },
  (t) => [
    unique("samples_storage_key_uq").on(t.storageKey),
    check("samples_document_type_ck", oneOf(t.documentType, DOCUMENT_TYPES)),
    check("samples_currency_ck", oneOf(t.currency, CURRENCIES)),
    check("samples_mime_type_ck", oneOf(t.mimeType, MIME_TYPES)),
    check("samples_word_source_ck", oneOf(t.wordSource, WORD_SOURCES)),
    check("samples_byte_size_ck", sql`${t.byteSize} between 1 and 10485760`),
    check("samples_page_count_ck", sql`${t.pageCount} between 1 and 5`),
    check("samples_storage_key_ck", sql`${t.storageKey} like 'samples/%'`),
  ],
);

export const documents = pgTable(
  "documents",
  {
    id: id(),
    workspaceId: uuid()
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    source: text({ enum: DOCUMENT_SOURCES }).notNull(),
    sampleKey: varchar({ length: 64 }).references(() => samples.key, { onDelete: "restrict" }),
    originalFilename: varchar({ length: 255 }).notNull(),
    mimeType: text({ enum: MIME_TYPES }).notNull(),
    byteSize: integer().notNull(),
    pageCount: smallint().notNull(),
    sha256: char({ length: 64 }).notNull(),
    storageKey: varchar({ length: 255 }).notNull(),
    status: text({ enum: DOCUMENT_STATUSES }).notNull().default("QUEUED"),
    failureReason: text({ enum: FAILURE_REASONS }),
    attempt: integer().notNull().default(1),
    runId: uuid(),
    reservedAiCalls: smallint().notNull().default(0),
    quotaIpKey: char({ length: 64 }),
    revision: integer().notNull().default(0),
    documentType: text({ enum: DOCUMENT_TYPES }),
    vendor: varchar({ length: 200 }),
    documentNumber: varchar({ length: 100 }),
    issueDate: date({ mode: "string" }),
    dueDate: date({ mode: "string" }),
    currency: text({ enum: CURRENCIES }),
    subtotalMinor: minor(),
    discountMinor: minor(),
    taxMinor: minor(),
    serviceChargeMinor: minor(),
    totalMinor: minor(),
    taxIncluded: boolean().notNull().default(false),
    fieldSources: jsonb().$type<FieldSources>().notNull().default({}),
    createdAt: createdAt(),
    updatedAt: createdAt(),
  },
  (t) => [
    unique("documents_ws_source_sha_uq").on(t.workspaceId, t.source, t.sha256),
    uniqueIndex("documents_upload_storage_key_uq").on(t.storageKey).where(sql`${t.source} = 'UPLOAD'`),
    index("documents_ws_created_idx").on(t.workspaceId, t.createdAt.desc().nullsFirst(), t.id.desc().nullsFirst()),
    check("documents_source_ck", oneOf(t.source, DOCUMENT_SOURCES)),
    check("documents_sample_key_ck", sql`(${t.source} = 'SAMPLE') = (${t.sampleKey} is not null)`),
    check("documents_mime_type_ck", oneOf(t.mimeType, MIME_TYPES)),
    check("documents_byte_size_ck", sql`${t.byteSize} between 1 and 10485760`),
    check("documents_page_count_ck", sql`${t.pageCount} between 1 and 5`),
    check("documents_status_ck", oneOf(t.status, DOCUMENT_STATUSES)),
    check("documents_failure_reason_ck", oneOf(t.failureReason, FAILURE_REASONS)),
    check("documents_failed_reason_ck", sql`(${t.status} = 'FAILED') = (${t.failureReason} is not null)`),
    check("documents_processing_run_ck", sql`(${t.status} = 'PROCESSING') = (${t.runId} is not null)`),
    check("documents_reserved_ai_calls_ck", sql`${t.reservedAiCalls} >= 0`),
    check("documents_document_type_ck", oneOf(t.documentType, DOCUMENT_TYPES)),
    check("documents_currency_ck", oneOf(t.currency, CURRENCIES)),
    check("documents_vendor_ck", notBlank(t.vendor)),
    check("documents_document_number_ck", notBlank(t.documentNumber)),
    check("documents_subtotal_ck", headerAmount(t.subtotalMinor)),
    check("documents_discount_ck", headerAmount(t.discountMinor)),
    check("documents_tax_ck", headerAmount(t.taxMinor)),
    check("documents_service_charge_ck", headerAmount(t.serviceChargeMinor)),
    check("documents_total_ck", headerAmount(t.totalMinor)),
    check(
      "documents_approved_complete_ck",
      sql`${t.status} <> 'APPROVED' or (${t.vendor} is not null and ${t.issueDate} is not null and ${t.currency} is not null and ${t.totalMinor} is not null)`,
    ),
  ],
);

const documentId = () =>
  uuid()
    .notNull()
    .references(() => documents.id, { onDelete: "cascade" });

export const documentPages = pgTable(
  "document_pages",
  {
    documentId: documentId(),
    pageNumber: smallint().notNull(),
    width: real().notNull(),
    height: real().notNull(),
    words: jsonb().$type<Word[]>().notNull(),
  },
  (t) => [
    primaryKey({ name: "document_pages_pk", columns: [t.documentId, t.pageNumber] }),
    check("document_pages_page_number_ck", sql`${t.pageNumber} between 1 and 5`),
    check("document_pages_size_ck", sql`${t.width} > 0 and ${t.height} > 0`),
  ],
);

export const extractions = pgTable(
  "extractions",
  {
    documentId: documentId().primaryKey(),
    runId: uuid().notNull(),
    result: jsonb().$type<ExtractionResult>().notNull(),
    model: varchar({ length: 64 }).notNull(),
    promptVersion: varchar({ length: 64 }).notNull(),
    wordSource: text({ enum: WORD_SOURCES }).notNull(),
    inputTokens: integer().notNull().default(0),
    outputTokens: integer().notNull().default(0),
    durationMs: integer().notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [check("extractions_word_source_ck", oneOf(t.wordSource, WORD_SOURCES))],
);

// unique (document_id, position) DEFERRABLE lives in the migration only; drizzle cannot express it
export const lineItems = pgTable(
  "line_items",
  {
    documentId: documentId(),
    id: uuid().notNull(),
    position: smallint().notNull(),
    extractionIndex: smallint(),
    description: varchar({ length: 500 }),
    quantity: numeric({ precision: 12, scale: 3 }),
    unitPriceMinor: minor(),
    lineTotalMinor: minor(),
    fieldSources: jsonb().$type<FieldSources>().notNull().default({}),
  },
  (t) => [
    primaryKey({ name: "line_items_pk", columns: [t.documentId, t.id] }),
    check("line_items_position_ck", sql`${t.position} between 0 and 199`),
    check("line_items_description_ck", notBlank(t.description)),
    check("line_items_quantity_ck", sql`${t.quantity} >= 0`),
    check("line_items_unit_price_ck", lineAmount(t.unitPriceMinor)),
    check("line_items_line_total_ck", lineAmount(t.lineTotalMinor)),
  ],
);

export const documentEvents = pgTable(
  "document_events",
  {
    id: id(),
    documentId: documentId(),
    type: text({ enum: EVENT_TYPES }).notNull(),
    revision: integer().notNull(),
    details: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    createdAt: createdAt(),
  },
  (t) => [index("document_events_document_idx").on(t.documentId, t.id), check("document_events_type_ck", oneOf(t.type, EVENT_TYPES))],
);

export const quotaUsage = pgTable(
  "quota_usage",
  {
    day: date({ mode: "string" }).notNull(),
    scope: text({ enum: QUOTA_SCOPES }).notNull(),
    scopeKey: varchar({ length: 64 }).notNull(),
    used: integer().notNull(),
  },
  (t) => [
    primaryKey({ name: "quota_usage_pk", columns: [t.day, t.scope, t.scopeKey] }),
    check("quota_usage_scope_ck", oneOf(t.scope, QUOTA_SCOPES)),
    check("quota_usage_used_ck", sql`${t.used} >= 1`),
  ],
);

export const fileDeletions = pgTable(
  "file_deletions",
  {
    storageKey: varchar({ length: 255 }).primaryKey(),
    attempts: integer().notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index("file_deletions_created_at_idx").on(t.createdAt), check("file_deletions_storage_key_ck", sql`${t.storageKey} like 'uploads/%'`)],
);
