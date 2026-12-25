import { describe, expect, it } from "vitest";
import type { DocumentTruth } from "@/shared/accuracy";
import type { ExtractedField, ExtractionResult } from "@/shared/extraction";
import { checkDocument, summarize, type ScoredDocument } from "../../scripts/documents/score";

const f = (value: ExtractedField["value"], grounded: boolean | null = true): ExtractedField => ({ raw: String(value), value, wordIds: [], grounded, candidates: [] });
const line = (description: string, lineTotal: number) => ({ description, quantity: "1", unitPrice: lineTotal, lineTotal });
const truth: DocumentTruth = { documentType: "RECEIPT", vendor: "Kedai", documentNumber: "A-1", issueDate: "2026-12-14", dueDate: null, currency: "IDR", subtotal: 300, discount: null, tax: 30, serviceCharge: null, total: 330, taxIncluded: false, lineItems: [line("Kopi", 100), line("Teh", 200)] };

function read(patch: Partial<ExtractionResult["fields"]> = {}, lines = truth.lineItems): ExtractionResult {
  const { vendor, documentNumber, issueDate, currency, subtotal, tax, total, taxIncluded } = truth;
  return {
    documentType: "RECEIPT",
    fields: { ...Object.fromEntries(Object.entries({ vendor, documentNumber, issueDate, currency, subtotal, tax, total, taxIncluded }).map(([key, value]) => [key, f(value)])), ...patch },
    lineItems: lines.map((item) => Object.fromEntries(Object.entries(item).map(([key, value]) => [key, f(value)]))),
  };
}
const wrong = (result: ExtractionResult | null) => checkDocument(truth, result).filter((check) => check.expected !== check.got).map((check) => `${check.field}:${check.flagged ? "flagged" : "silent"}`);
const scored = (key: string, result: ExtractionResult | null, patch: Partial<ScoredDocument> = {}): ScoredDocument => ({ key, capture: "digital", synthetic: true, checks: checkDocument(truth, result), durationMs: 100, inputTokens: 1_000, outputTokens: 100, ...patch });
const run = { model: "m", promptVersion: "p", date: "2026-12-26", price: { input: 1, output: 10 } };

describe("checkDocument", () => {
  it("accepts an exact answer only", () => {
    expect(wrong(read())).toEqual([]);
    expect(wrong(read({ vendor: f("kedai") }))).toEqual(["vendor:silent"]);
  });

  it("knows whether the reviewer would have been warned", () => {
    expect(wrong(read({ total: f(331) }))).toEqual(["total:flagged"]);
    expect(wrong(read({ vendor: f("Kedal", false) }))).toEqual(["vendor:flagged"]);
    expect(wrong(read({ issueDate: f(null, null) }))).toEqual(["issueDate:flagged"]);
  });

  it("counts a value that is not printed anywhere", () => {
    expect(wrong(read({ dueDate: f("2026-12-20") }))).toEqual(["dueDate:silent"]);
  });

  it("does not let one missing or extra line spoil the others", () => {
    expect(wrong(read({}, [truth.lineItems[1]!]))).toEqual(["description", "quantity", "unitPrice", "lineTotal"].map((key) => `lineItems.${key}:flagged`));
    expect(wrong(read({}, [line("Judul", 7), ...truth.lineItems])).filter((entry) => entry.startsWith("lineItems.description"))).toEqual(["lineItems.description:silent"]);
  });

  it("counts every value of an unreadable document as wrong", () => {
    expect(wrong(null)).toHaveLength(9 + 8);
  });
});

describe("summarize", () => {
  const report = summarize([scored("good", read()), scored("bad", read({ total: f(331), dueDate: f("2026-12-20") }), { capture: "photo", durationMs: 300 }), scored("lost", null, { capture: "scan", reason: "UNREADABLE_DOCUMENT", durationMs: 900 })], run);
  const field = (name: string) => report.fields.find((entry) => entry.field === name)!;

  it("separates digital files from images, and invented values from wrong ones", () => {
    expect(field("total")).toEqual({ field: "total", digital: { correct: 1, printed: 1, extra: 0 }, image: { correct: 0, printed: 2, extra: 0 } });
    expect(field("dueDate").image).toEqual({ correct: 0, printed: 0, extra: 1 });
    expect(report.documents).toEqual({ total: 3, synthetic: 3, digital: 1, image: 2 });
    expect(report.untouched).toEqual({ digital: 1, image: 0 });
  });

  it("lists every failure, and an unreadable document once", () => {
    expect(report.failures.map((failure) => [failure.key, failure.field, failure.reason])).toEqual([["bad", "dueDate", undefined], ["bad", "total", undefined], ["lost", null, "UNREADABLE_DOCUMENT"]]);
  });

  it("averages the cost and reports the median time", () => {
    expect(report.perDocument).toEqual({ medianMs: 300, slowestMs: 900, costUsd: 0.002, inputTokens: 1_000, outputTokens: 100 });
  });
});
