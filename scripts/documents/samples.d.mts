import type { Currency, DocumentType } from "@/shared/vocabulary";

export type DocumentSpec = { key: string; type: DocumentType; currency: Currency; hasIssues: boolean };
export const SAMPLES: DocumentSpec[];
