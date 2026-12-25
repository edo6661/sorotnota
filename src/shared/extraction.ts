import type { DocumentType } from "./vocabulary";

export const HEADER_FIELD_KEYS = ["vendor", "documentNumber", "issueDate", "dueDate", "currency", "subtotal", "discount", "tax", "serviceCharge", "total", "taxIncluded"] as const;
export type HeaderFieldKey = (typeof HEADER_FIELD_KEYS)[number];

export const LINE_FIELD_KEYS = ["description", "quantity", "unitPrice", "lineTotal"] as const;
export type LineFieldKey = (typeof LINE_FIELD_KEYS)[number];

// integers from 0 to 10000, relative to the page as displayed, origin top left
export type Word = { id: number; text: string; x: number; y: number; w: number; h: number };

export type SamplePage = { pageNumber: number; width: number; height: number; words: Word[] };

export type FieldSource = { origin: "AI" | "USER"; wordIds: number[]; grounded: boolean | null; candidates: string[] };
export type FieldSources = Partial<Record<HeaderFieldKey | LineFieldKey, FieldSource>>;

export type ExtractedField = { raw: string | null; value: string | number | boolean | null; wordIds: number[]; grounded: boolean | null; candidates: string[] };
export type ExtractionResult = {
  documentType: DocumentType;
  fields: Partial<Record<HeaderFieldKey, ExtractedField>>;
  lineItems: Partial<Record<LineFieldKey, ExtractedField>>[];
};
