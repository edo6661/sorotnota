import type { AccuracyReport } from "@/shared/accuracy";
import results from "../../../evaluation/results.json";

// null until scripts/documents/evaluate.ts has run with the real provider
export const accuracyReport = results as AccuracyReport | null;
