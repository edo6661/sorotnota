import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { correct, type Current } from "@/server/domain/correct";
import { correctionSchema, fieldPath, type CorrectionInput } from "@/shared/corrections";
import { parseDates } from "@/shared/dates";
import type { LineItem } from "@/shared/documents";
import type { FieldSource } from "@/shared/extraction";
import { parseMoney } from "@/shared/money";

const ai = (wordIds: number[], grounded: boolean | null = true, candidates: string[] = []): FieldSource => ({ origin: "AI", wordIds, grounded, candidates });
const user = (wordIds: number[] = []): FieldSource => ({ origin: "USER", wordIds, grounded: null, candidates: [] });
const line = (id: string, description: string): LineItem => ({ id, extractionIndex: 0, description, quantity: "1", unitPrice: 100, lineTotal: 100, sources: { description: ai([1]), quantity: ai([2]) } });
const [a, b, c] = [randomUUID(), randomUUID(), randomUUID()];
const current: Current = {
  fields: { vendor: "Toko Maju", documentNumber: null, issueDate: null, dueDate: null, currency: "IDR", subtotal: null, discount: null, tax: null, serviceCharge: null, total: 500, taxIncluded: false },
  sources: { vendor: ai([0]), issueDate: ai([3], true, ["2026-04-03", "2026-03-04"]), total: ai([], false) },
  lineItems: [line(a, "Kopi"), line(b, "Teh")],
};
const run = (input: Omit<CorrectionInput, "revision">) => correct(current, correctionSchema.parse({ revision: 0, ...input }));

describe("correct", () => {
  it("changes only the edited value and says that a person did it", () => {
    const { fields, sources, changes, linesChanged } = run({ fields: { total: { value: 700, wordIds: [9, 9] } } });
    expect(fields).toEqual({ ...current.fields, total: 700 });
    expect(sources).toEqual({ ...current.sources, total: user([9]) });
    expect(changes).toEqual([{ path: "total", from: 500, to: 700 }]);
    expect(linesChanged).toBe(false);
  });

  it("keeps the source of an unchanged value, unless other words are chosen for it", () => {
    expect(run({ fields: { vendor: { value: " Toko Maju " }, total: { value: 500 }, issueDate: { value: null, wordIds: [4] } } }).changes).toEqual([]);
    expect(run({ fields: { vendor: { value: "Toko Maju", wordIds: [0] } } }).changes).toEqual([]);
    const twoWords = { ...current, sources: { vendor: ai([1, 2]) } };
    expect(correct(twoWords, correctionSchema.parse({ revision: 0, fields: { vendor: { value: "Toko Maju", wordIds: [2, 1] } } })).changes).toEqual([]);
    expect(run({ fields: { total: { value: 500, wordIds: [7] } } }).sources.total).toEqual(user([7]));
  });

  it("treats clearing and choosing a date as decisions of the person", () => {
    expect(run({ fields: { vendor: { value: "  ", wordIds: [0] } } })).toMatchObject({ fields: { vendor: null }, sources: { vendor: user() } });
    expect(run({ fields: { issueDate: { value: "2026-04-03" } } }).sources.issueDate).toEqual(user());
  });

  it("edits, adds, deletes, and moves lines", () => {
    const edited = run({ lineItems: [{ id: a, quantity: { value: "2.50" } }, { id: b }] });
    expect(edited.lineItems[0]).toEqual({ ...current.lineItems[0], quantity: "2.5", sources: { description: ai([1]), quantity: user() } });
    expect(edited.lineItems[1]).toEqual(current.lineItems[1]);
    expect(edited.changes).toEqual([{ path: `lineItems.${a}.quantity`, from: "1", to: "2.5" }]);

    const replaced = run({ lineItems: [{ id: c, description: { value: "Roti" }, lineTotal: { value: -100 } }, { id: b }] });
    expect(replaced.lineItems[0]).toEqual({ id: c, extractionIndex: null, description: "Roti", quantity: null, unitPrice: null, lineTotal: -100, sources: { description: user(), quantity: user(), unitPrice: user(), lineTotal: user() } });
    expect(replaced.changes.map(({ path }) => path)).toEqual([`lineItems.${c}`, `lineItems.${a}`]);

    expect(run({ lineItems: [{ id: b }, { id: a }] }).changes).toEqual([{ path: "lineItems", from: [a, b], to: [b, a] }]);
    expect(run({ lineItems: [{ id: a }, { id: b }] })).toMatchObject({ linesChanged: false, changes: [] });
    expect(run({ lineItems: [] }).lineItems).toEqual([]);
    // the original is not touched
    expect(current.lineItems[0]!.quantity).toBe("1");
  });
});

describe("correctionSchema", () => {
  const refused = (fields: object, lineItems?: object[]) => {
    const body = { revision: 0, fields, ...(lineItems ? { lineItems } : {}) };
    const parsed = correctionSchema.safeParse(body);
    return parsed.success ? null : [...new Set(parsed.error.issues.map((issue) => fieldPath(issue.path, body)))];
  };

  it("refuses values that cannot be stored exactly, and names the field", () => {
    expect(refused({ total: { value: -1 } })).toEqual(["total"]);
    expect(refused({ total: { value: 1.5 } })).toEqual(["total"]);
    expect(refused({ total: { value: 10_000_000_000_001 } })).toEqual(["total"]);
    expect(refused({ vendor: { value: "x".repeat(201) } })).toEqual(["vendor"]);
    expect(refused({ issueDate: { value: "2026-02-30" } })).toEqual(["issueDate"]);
    expect(refused({ currency: { value: "EUR" } })).toEqual(["currency"]);
    expect(refused({ taxIncluded: { value: null } })).toEqual(["taxIncluded"]);
    expect(refused({}, [{ id: a, quantity: { value: "1.2345" } }])).toEqual([`lineItems.${a}.quantity`]);
    expect(refused({}, [{ id: a }, { id: a.toUpperCase() }])).toEqual(["lineItems"]);
    expect(refused({}, Array.from({ length: 201 }, () => ({ id: randomUUID() })))).toEqual(["lineItems"]);
  });

  it("reports one error per value, however many words are wrong", () => {
    const wordIds = Array(500).fill(-1);
    const body = { revision: 0, lineItems: Array.from({ length: 200 }, () => ({ id: randomUUID(), description: { value: null, wordIds }, quantity: { value: null, wordIds }, unitPrice: { value: null, wordIds }, lineTotal: { value: null, wordIds } })) };
    expect(correctionSchema.safeParse(body).error!.issues).toHaveLength(800);
  });

  it("answers very long text at once", () => {
    const long = ["0".repeat(900_000) + "x", `1.${"0".repeat(900_000)}1`, `1${"-".repeat(900_000)}x`, `1${" ".repeat(900_000)}x`];
    const started = performance.now();
    for (const value of long) {
      expect(refused({}, [{ id: a, quantity: { value } }])).toEqual([`lineItems.${a}.quantity`]);
      expect(refused({ issueDate: { value }, vendor: { value } })).toEqual(["vendor", "issueDate"]);
      expect([parseMoney(value), parseDates(value)]).toEqual([null, []]);
    }
    // this took minutes before the length was limited
    expect(performance.now() - started).toBeLessThan(1_000);
  });

  it("refuses a client that states where a value came from", () => {
    expect(refused({ total: { value: 1, origin: "AI" } })).toEqual(["total"]);
    expect(refused({ status: { value: "APPROVED" } })).toEqual([null]);
  });
});
