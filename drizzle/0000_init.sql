CREATE TABLE "document_events" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"document_id" uuid NOT NULL,
	"type" text NOT NULL,
	"revision" integer NOT NULL,
	"details" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "document_events_type_ck" CHECK ("document_events"."type" in ('EXTRACTED', 'FAILED', 'RETRIED', 'EDITED', 'APPROVED', 'REJECTED', 'REOPENED'))
);
--> statement-breakpoint
CREATE TABLE "document_pages" (
	"document_id" uuid NOT NULL,
	"page_number" smallint NOT NULL,
	"width" real NOT NULL,
	"height" real NOT NULL,
	"words" jsonb NOT NULL,
	CONSTRAINT "document_pages_pk" PRIMARY KEY("document_id","page_number"),
	CONSTRAINT "document_pages_page_number_ck" CHECK ("document_pages"."page_number" between 1 and 5),
	CONSTRAINT "document_pages_size_ck" CHECK ("document_pages"."width" > 0 and "document_pages"."height" > 0)
);
--> statement-breakpoint
CREATE TABLE "documents" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"source" text NOT NULL,
	"sample_key" varchar(64),
	"original_filename" varchar(255) NOT NULL,
	"mime_type" text NOT NULL,
	"byte_size" integer NOT NULL,
	"page_count" smallint NOT NULL,
	"sha256" char(64) NOT NULL,
	"storage_key" varchar(255) NOT NULL,
	"status" text DEFAULT 'QUEUED' NOT NULL,
	"failure_reason" text,
	"attempt" integer DEFAULT 1 NOT NULL,
	"run_id" uuid,
	"reserved_ai_calls" smallint DEFAULT 0 NOT NULL,
	"quota_ip_key" char(64),
	"revision" integer DEFAULT 0 NOT NULL,
	"document_type" text,
	"vendor" varchar(200),
	"document_number" varchar(100),
	"issue_date" date,
	"due_date" date,
	"currency" text,
	"subtotal_minor" bigint,
	"discount_minor" bigint,
	"tax_minor" bigint,
	"service_charge_minor" bigint,
	"total_minor" bigint,
	"tax_included" boolean DEFAULT false NOT NULL,
	"field_sources" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "documents_ws_source_sha_uq" UNIQUE("workspace_id","source","sha256"),
	CONSTRAINT "documents_source_ck" CHECK ("documents"."source" in ('UPLOAD', 'SAMPLE')),
	CONSTRAINT "documents_sample_key_ck" CHECK (("documents"."source" = 'SAMPLE') = ("documents"."sample_key" is not null)),
	CONSTRAINT "documents_mime_type_ck" CHECK ("documents"."mime_type" in ('application/pdf', 'image/jpeg', 'image/png')),
	CONSTRAINT "documents_byte_size_ck" CHECK ("documents"."byte_size" between 1 and 10485760),
	CONSTRAINT "documents_page_count_ck" CHECK ("documents"."page_count" between 1 and 5),
	CONSTRAINT "documents_status_ck" CHECK ("documents"."status" in ('QUEUED', 'PROCESSING', 'NEEDS_REVIEW', 'APPROVED', 'REJECTED', 'FAILED')),
	CONSTRAINT "documents_failure_reason_ck" CHECK ("documents"."failure_reason" in ('UNSUPPORTED_DOCUMENT', 'UNREADABLE_DOCUMENT', 'TOO_MUCH_CONTENT', 'AI_UNAVAILABLE', 'QUOTA_EXCEEDED', 'PROCESSING_ERROR')),
	CONSTRAINT "documents_failed_reason_ck" CHECK (("documents"."status" = 'FAILED') = ("documents"."failure_reason" is not null)),
	CONSTRAINT "documents_processing_run_ck" CHECK (("documents"."status" = 'PROCESSING') = ("documents"."run_id" is not null)),
	CONSTRAINT "documents_reserved_ai_calls_ck" CHECK ("documents"."reserved_ai_calls" >= 0),
	CONSTRAINT "documents_document_type_ck" CHECK ("documents"."document_type" in ('INVOICE', 'RECEIPT')),
	CONSTRAINT "documents_currency_ck" CHECK ("documents"."currency" in ('IDR', 'USD')),
	CONSTRAINT "documents_vendor_ck" CHECK ("documents"."vendor" ~ '\S'),
	CONSTRAINT "documents_document_number_ck" CHECK ("documents"."document_number" ~ '\S'),
	CONSTRAINT "documents_subtotal_ck" CHECK ("documents"."subtotal_minor" between 0 and 10000000000000),
	CONSTRAINT "documents_discount_ck" CHECK ("documents"."discount_minor" between 0 and 10000000000000),
	CONSTRAINT "documents_tax_ck" CHECK ("documents"."tax_minor" between 0 and 10000000000000),
	CONSTRAINT "documents_service_charge_ck" CHECK ("documents"."service_charge_minor" between 0 and 10000000000000),
	CONSTRAINT "documents_total_ck" CHECK ("documents"."total_minor" between 0 and 10000000000000),
	CONSTRAINT "documents_approved_complete_ck" CHECK ("documents"."status" <> 'APPROVED' or ("documents"."vendor" is not null and "documents"."issue_date" is not null and "documents"."currency" is not null and "documents"."total_minor" is not null))
);
--> statement-breakpoint
CREATE TABLE "extractions" (
	"document_id" uuid PRIMARY KEY NOT NULL,
	"run_id" uuid NOT NULL,
	"result" jsonb NOT NULL,
	"model" varchar(64) NOT NULL,
	"prompt_version" varchar(64) NOT NULL,
	"word_source" text NOT NULL,
	"input_tokens" integer DEFAULT 0 NOT NULL,
	"output_tokens" integer DEFAULT 0 NOT NULL,
	"duration_ms" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "extractions_word_source_ck" CHECK ("extractions"."word_source" in ('PDF_TEXT', 'OCR', 'MIXED'))
);
--> statement-breakpoint
CREATE TABLE "file_deletions" (
	"storage_key" varchar(255) PRIMARY KEY NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "file_deletions_storage_key_ck" CHECK ("file_deletions"."storage_key" like 'uploads/%')
);
--> statement-breakpoint
CREATE TABLE "line_items" (
	"document_id" uuid NOT NULL,
	"id" uuid NOT NULL,
	"position" smallint NOT NULL,
	"extraction_index" smallint,
	"description" varchar(500),
	"quantity" numeric(12, 3),
	"unit_price_minor" bigint,
	"line_total_minor" bigint,
	"field_sources" jsonb DEFAULT '{}'::jsonb NOT NULL,
	CONSTRAINT "line_items_pk" PRIMARY KEY("document_id","id"),
	CONSTRAINT "line_items_position_ck" CHECK ("line_items"."position" between 0 and 199),
	CONSTRAINT "line_items_description_ck" CHECK ("line_items"."description" ~ '\S'),
	CONSTRAINT "line_items_quantity_ck" CHECK ("line_items"."quantity" >= 0),
	CONSTRAINT "line_items_unit_price_ck" CHECK ("line_items"."unit_price_minor" between -10000000000000 and 10000000000000),
	CONSTRAINT "line_items_line_total_ck" CHECK ("line_items"."line_total_minor" between -10000000000000 and 10000000000000)
);
--> statement-breakpoint
CREATE TABLE "quota_usage" (
	"day" date NOT NULL,
	"scope" text NOT NULL,
	"scope_key" varchar(64) NOT NULL,
	"used" integer NOT NULL,
	CONSTRAINT "quota_usage_pk" PRIMARY KEY("day","scope","scope_key"),
	CONSTRAINT "quota_usage_scope_ck" CHECK ("quota_usage"."scope" in ('WORKSPACE', 'IP', 'TOTAL')),
	CONSTRAINT "quota_usage_used_ck" CHECK ("quota_usage"."used" >= 1)
);
--> statement-breakpoint
CREATE TABLE "samples" (
	"key" varchar(64) PRIMARY KEY NOT NULL,
	"position" smallint NOT NULL,
	"document_type" text NOT NULL,
	"currency" text NOT NULL,
	"has_issues" boolean DEFAULT false NOT NULL,
	"original_filename" varchar(255) NOT NULL,
	"mime_type" text NOT NULL,
	"byte_size" integer NOT NULL,
	"page_count" smallint NOT NULL,
	"sha256" char(64) NOT NULL,
	"storage_key" varchar(255) NOT NULL,
	"pages" jsonb NOT NULL,
	"result" jsonb NOT NULL,
	"model" varchar(64) NOT NULL,
	"prompt_version" varchar(64) NOT NULL,
	"word_source" text NOT NULL,
	CONSTRAINT "samples_storage_key_uq" UNIQUE("storage_key"),
	CONSTRAINT "samples_document_type_ck" CHECK ("samples"."document_type" in ('INVOICE', 'RECEIPT')),
	CONSTRAINT "samples_currency_ck" CHECK ("samples"."currency" in ('IDR', 'USD')),
	CONSTRAINT "samples_mime_type_ck" CHECK ("samples"."mime_type" in ('application/pdf', 'image/jpeg', 'image/png')),
	CONSTRAINT "samples_word_source_ck" CHECK ("samples"."word_source" in ('PDF_TEXT', 'OCR', 'MIXED')),
	CONSTRAINT "samples_byte_size_ck" CHECK ("samples"."byte_size" between 1 and 10485760),
	CONSTRAINT "samples_page_count_ck" CHECK ("samples"."page_count" between 1 and 5),
	CONSTRAINT "samples_storage_key_ck" CHECK ("samples"."storage_key" like 'samples/%')
);
--> statement-breakpoint
CREATE TABLE "workspaces" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"token_hash" char(64) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "workspaces_token_hash_uq" UNIQUE("token_hash")
);
--> statement-breakpoint
ALTER TABLE "document_events" ADD CONSTRAINT "document_events_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_pages" ADD CONSTRAINT "document_pages_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_sample_key_samples_key_fk" FOREIGN KEY ("sample_key") REFERENCES "public"."samples"("key") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "extractions" ADD CONSTRAINT "extractions_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "line_items" ADD CONSTRAINT "line_items_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "document_events_document_idx" ON "document_events" USING btree ("document_id","id");--> statement-breakpoint
CREATE UNIQUE INDEX "documents_upload_storage_key_uq" ON "documents" USING btree ("storage_key") WHERE "documents"."source" = 'UPLOAD';--> statement-breakpoint
CREATE INDEX "documents_ws_created_idx" ON "documents" USING btree ("workspace_id","created_at" DESC NULLS FIRST,"id" DESC NULLS FIRST);--> statement-breakpoint
CREATE INDEX "file_deletions_created_at_idx" ON "file_deletions" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "workspaces_expires_at_idx" ON "workspaces" USING btree ("expires_at");--> statement-breakpoint
-- written by hand: drizzle cannot express a deferrable constraint; reordering lines swaps positions inside one transaction
ALTER TABLE "line_items" ADD CONSTRAINT "line_items_document_position_uq" UNIQUE ("document_id","position") DEFERRABLE INITIALLY DEFERRED;
