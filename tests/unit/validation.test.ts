import { describe, expect, it } from "vitest";
import type { FieldSource } from "@/shared/extraction";
import { validate, type HeaderValues, type ValidationInput } from "@/shared/validation";

const fields: HeaderValues = { vendor: "Toko Contoh", documentNumber: "A-1", issueDate: "2026-12-01", dueDate: null, currency: "IDR", subtotal: 10_000, discount: null, tax: 1_100, serviceCharge: null, total: 11_100, taxIncluded: false };
const line = { id: "l1", description: "Kopi", quantity: "2", unitPrice: 5_000, lineTotal: 10_000, sources: {} };
const ai = (patch: Partial<FieldSource>): FieldSource => ({ origin: "AI", wordIds: [], grounded: true, candidates: [], ...patch });

function codes(patch: Partial<Omit<ValidationInput, "fields">> & { fields?: Partial<HeaderValues> } = {}) {
  return validate({ sources: {}, lineItems: [line], possibleDuplicate: false, ...patch, fields: { ...fields, ...patch.fields } }).map((flag) => `${flag.level}:${flag.code}:${flag.path}`);
}

describe("validate", () => {
  it("finds nothing wrong with matching sums", () => {
    expect(codes()).toEqual([]);
    expect(codes({ fields: { discount: 1_000, serviceCharge: 500, total: 10_600 } })).toEqual([]);
  });

  it("blocks on each missing required field", () => {
    expect(codes({ fields: { vendor: null, issueDate: null, currency: null, total: null } })).toEqual(["vendor", "issueDate", "currency", "total"].map((path) => `BLOCKING:MISSING_REQUIRED:${path}`));
  });

  it("does not require the number or due date", () => {
    expect(codes({ fields: { documentNumber: null, dueDate: null } })).toEqual([]);
  });

  it("flags a wrong total, to the last unit", () => {
    expect(codes({ fields: { total: 11_101 } })).toEqual(["WARNING:TOTAL_MISMATCH:total"]);
  });

  it("does not add tax that is already included", () => {
    expect(codes({ fields: { total: 10_000, taxIncluded: true } })).toEqual([]);
    expect(codes({ fields: { total: 10_000, taxIncluded: false } })).toEqual(["WARNING:TOTAL_MISMATCH:total"]);
  });

  it("skips sums that cannot be compared", () => {
    expect(codes({ fields: { subtotal: null } })).toEqual([]);
    expect(codes({ lineItems: [] })).toEqual([]);
    expect(codes({ lineItems: [line, { ...line, id: "l2", lineTotal: null }] })).toEqual([]);
  });

  it("flags lines that do not add up, including negative ones", () => {
    expect(codes({ lineItems: [line, { ...line, id: "l2", lineTotal: -1_000 }] })).toEqual(["WARNING:LINES_MISMATCH:subtotal"]);
  });

  it("flags only AI values as ungrounded or ambiguous", () => {
    expect(codes({ sources: { vendor: ai({ grounded: false }), tax: ai({ grounded: null }), total: { ...ai({ grounded: false }), origin: "USER" } } })).toEqual(["WARNING:UNGROUNDED:vendor"]);
    expect(codes({ fields: { dueDate: null }, sources: { dueDate: ai({ candidates: ["2026-04-03", "2026-03-04"] }) } })).toEqual(["WARNING:AMBIGUOUS_DATE:dueDate"]);
    expect(codes({ lineItems: [{ ...line, sources: { quantity: ai({ grounded: false }) } }] })).toEqual(["WARNING:UNGROUNDED:lineItems.l1.quantity"]);
  });

  it("passes on a possible duplicate", () => {
    expect(codes({ possibleDuplicate: true })).toEqual(["WARNING:POSSIBLE_DUPLICATE:null"]);
  });
});
