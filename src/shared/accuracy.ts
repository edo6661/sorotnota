import type { HeaderFieldKey, LineFieldKey } from "./extraction";
import type { DocumentType } from "./vocabulary";

export type FieldValue = string | number | boolean | null;
export type DocumentTruth = { documentType: DocumentType } & Record<HeaderFieldKey, FieldValue> & { lineItems: Record<LineFieldKey, FieldValue>[] };

// a scan and a phone photo both go through OCR
export type Capture = "digital" | "scan" | "photo";
export type TestDocument = { key: string; file: string; capture: Capture; synthetic: boolean; truth: DocumentTruth };

export type MeasuredField = HeaderFieldKey | "documentType" | `lineItems.${LineFieldKey}`;
// `printed` counts the values on the documents; `extra` counts values given where nothing is printed
export type Tally = { correct: number; printed: number; extra: number };
export type Failure = { key: string; field: MeasuredField | null; expected: FieldValue; got: FieldValue; flagged: boolean; reason?: string };

export type AccuracyReport = {
  model: string;
  promptVersion: string;
  date: string;
  documents: { total: number; synthetic: number; digital: number; image: number };
  fields: { field: MeasuredField; digital: Tally; image: Tally }[];
  untouched: { digital: number; image: number };
  wrongValues: { total: number; flagged: number };
  perDocument: { medianMs: number; slowestMs: number; costUsd: number; inputTokens: number; outputTokens: number };
  failures: Failure[];
};
