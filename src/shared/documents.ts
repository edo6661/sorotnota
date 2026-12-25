import type { ExtractionResult, FieldSource, HeaderFieldKey, LineFieldKey, Word } from "./extraction";
import type { Flag, HeaderValues, LineValues } from "./validation";
import type { Currency, DocumentSource, DocumentStatus, DocumentType, EventType, FailureReason, MimeType } from "./vocabulary";

export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_PAGES = 5;
export const MAX_LINE_ITEMS = 200;

type DocumentBase = {
  id: string;
  source: DocumentSource;
  sampleKey: string | null;
  originalFilename: string;
  mimeType: MimeType;
  byteSize: number;
  pageCount: number;
  status: DocumentStatus;
  failureReason: FailureReason | null;
  documentType: DocumentType | null;
  revision: number;
  createdAt: string;
  updatedAt: string;
};

export type DocumentListItem = DocumentBase & {
  vendor: string | null;
  documentNumber: string | null;
  issueDate: string | null;
  currency: Currency | null;
  total: number | null;
  flagCounts: { blocking: number; warning: number };
};

export type DocumentList = { items: DocumentListItem[]; nextCursor: string | null; counts: Record<DocumentStatus, number> };

export type LineItem = LineValues & { extractionIndex: number | null; sources: Partial<Record<LineFieldKey, FieldSource>> };

export type DocumentDetail = DocumentBase & {
  fields: HeaderValues;
  sources: Partial<Record<HeaderFieldKey, FieldSource>>;
  lineItems: LineItem[];
  flags: Flag[];
  duplicateOf: { id: string; originalFilename: string } | null;
  // the first AI result, kept unchanged next to the current values
  original: ExtractionResult | null;
};

export type DocumentPage = { pageNumber: number; width: number; height: number; words: Word[] };

export type DocumentEvent = { id: string; type: EventType; revision: number; details: Record<string, unknown>; createdAt: string };

export type SampleItem = { key: string; documentType: DocumentType; currency: Currency; hasIssues: boolean; originalFilename: string; mimeType: MimeType; byteSize: number; pageCount: number };

export type UploadResult = { document: DocumentListItem; existing: boolean };

export type Quota = { used: number; limit: number; uploadsAvailable: boolean; resetsAt: string };
