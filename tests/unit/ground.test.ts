import { describe, expect, it } from "vitest";
import type { HeaderFieldKey } from "@/shared/extraction";
import { groundExtraction } from "@/worker/extraction/ground";
import { aiExtractionSchema, type AiExtraction } from "@/worker/extraction/schema";
import { aiAnswer, makePage, none } from "../support/extraction";

//            0    1      2          3       4  5            6         7      8     9        10     11 12     13
const page = makePage(["TOKO MAJU 03/04/2026 25/12/2026", "Kopi 2 Rp 15.000 30.000", "Diskon -5.000", "TOTAL Rp 25.000,00", "Qty 1,5"]);
const id = (text: string) => page.words.find((word) => word.text === text)!.id;
const ground = (values: Partial<AiExtraction>) => groundExtraction(aiAnswer(values), [page], "RECEIPT");
const header = (key: HeaderFieldKey, value: AiExtraction[Exclude<HeaderFieldKey, "taxIncluded" | "currency">]) => ground({ [key]: value }).fields[key];

describe("groundExtraction", () => {
  it("accepts a value only when its own words say the same", () => {
    expect(header("vendor", { value: "Toko Maju", wordIds: [id("TOKO"), id("MAJU")] })).toEqual({ raw: "Toko Maju", value: "Toko Maju", wordIds: [0, 1], grounded: true, candidates: [] });
    expect(header("total", { value: "25000.00", wordIds: [id("25.000,00")] })).toMatchObject({ value: 2_500_000, grounded: true });
    for (const wordIds of [[], [999], [id("30.000")], [id("25.000,00"), id("25.000,00")], [id("TOTAL"), id("25.000,00")]]) {
      expect(header("total", { value: "25000.00", wordIds }), JSON.stringify(wordIds)).toMatchObject({ value: 2_500_000, wordIds: [], grounded: false });
    }
  });

  it("never joins separate words into one amount", () => {
    // "2" and "15.000" read together would be 215.000
    const lines = makePage(["Kopi 2 15.000 30.000", "Rp 1 500", "- 5.000", "Teh 25.000."]);
    const total = (value: string, wordIds: number[]) => groundExtraction(aiAnswer({ total: { value, wordIds } }), [lines], "RECEIPT").fields.total!.grounded;
    expect(total("215000", [1, 2])).toBe(false);
    expect(total("1500", [4, 5, 6])).toBe(false);
    expect(total("25000", [10])).toBe(true);
    const discount = groundExtraction(aiAnswer({ discount: { value: "5000", wordIds: [7, 8] } }), [lines], "RECEIPT").fields.discount;
    expect(discount).toMatchObject({ value: 500_000, grounded: true });
  });

  it("needs one stretch of print, which may wrap to the next line", () => {
    const wrapped = makePage(["Kertas 2 10.000", "Premium"]);
    const other = { ...makePage(["Maju"]), pageNumber: 2, words: [{ id: 9, text: "Maju", x: 0, y: 200, w: 800, h: 200 }] };
    const vendor = (value: string, wordIds: number[]) => groundExtraction(aiAnswer({ vendor: { value, wordIds } }), [wrapped, other], "RECEIPT").fields.vendor!.grounded;
    expect(vendor("Kertas Premium", [0, 3])).toBe(true);
    expect(vendor("Premium Kertas", [3, 0])).toBe(false);
    expect(vendor("Kertas 10.000", [0, 2])).toBe(false);
    expect(vendor("Kertas Maju", [0, 9])).toBe(false);
    // two items below each other are not one wrapped name
    const items = makePage(["Kopi 10.000", "Susu 12.000"]);
    expect(groundExtraction(aiAnswer({ vendor: { value: "Kopi Susu", wordIds: [0, 2] } }), [items], "RECEIPT").fields.vendor!.grounded).toBe(false);
  });

  it("accepts a currency mark cited in several places when every place shows it", () => {
    const lines = makePage(["Kopi Rp 10.000", "Susu Rp 12.000"]);
    const currency = (wordIds: number[]) => groundExtraction(aiAnswer({ currency: { value: "IDR", wordIds } }), [lines], "RECEIPT").fields.currency!.grounded;
    expect(currency([1, 4])).toBe(true);
    expect(currency([1, 3])).toBe(false);
    expect(currency([])).toBe(false);
  });

  it("keeps digits apart that punctuation separates", () => {
    const lines = makePage(["Aqua 1.5L", "INV-12/3", "S$ 5", "US$ 5", "Rpm 5"]);
    const fields = (values: Partial<AiExtraction>) => groundExtraction(aiAnswer(values), [lines], "RECEIPT").fields;
    expect(fields({ vendor: { value: "Aqua 15L", wordIds: [0, 1] } }).vendor).toMatchObject({ grounded: false });
    expect(fields({ documentNumber: { value: "INV-1/23", wordIds: [2] } }).documentNumber).toMatchObject({ grounded: false });
    expect(fields({ documentNumber: { value: "inv 12/3", wordIds: [2] } }).documentNumber).toMatchObject({ grounded: true });
    expect([3, 5].map((id) => fields({ currency: { value: "USD", wordIds: [id] } }).currency!.grounded)).toEqual([false, true]);
    expect(fields({ currency: { value: "IDR", wordIds: [7] } }).currency).toMatchObject({ grounded: false });
  });

  it("claims nothing for a quantity with two readings, and removes characters that cannot be stored", () => {
    const lines = makePage(["1.000 pcs"]);
    for (const value of ["1", "1000"]) {
      const result = groundExtraction(aiAnswer({ lineItems: [{ description: none(), quantity: { value, wordIds: [0] }, unitPrice: none(), lineTotal: none() }] }), [lines], "RECEIPT");
      expect(result.lineItems[0]!.quantity).toMatchObject({ value, grounded: false });
    }
    expect(header("vendor", { value: "TOKO\u0000MAJU\ud800", wordIds: [0, 1] })).toMatchObject({ raw: "TOKO MAJU", value: "TOKO MAJU", grounded: true });
  });

  it("reads an amount that the model copied as printed", () => {
    for (const value of ["25.000", "25.000,00", "Rp 25.000", "25,000.00"]) expect(header("total", { value, wordIds: [id("25.000,00")] }), value).toMatchObject({ raw: value, value: 2_500_000, grounded: true });
    // still compared with the words, so a wrong copy is not accepted as found
    expect(header("total", { value: "2.500", wordIds: [id("25.000,00")] })).toMatchObject({ value: 250_000, wordIds: [], grounded: false });
    expect(header("total", { value: "25.00.0", wordIds: [id("25.000,00")] })).toMatchObject({ value: null, grounded: false });
  });

  it("keeps an unreadable value only as raw text", () => {
    expect(header("total", { value: "about 25", wordIds: [id("25.000,00")] })).toEqual({ raw: "about 25", value: null, wordIds: [], grounded: false, candidates: [] });
    expect(header("total", { value: "-25000", wordIds: [] })).toMatchObject({ value: null, grounded: false });
    expect(header("total", { value: "100000000000.01", wordIds: [] })).toMatchObject({ value: null, grounded: false });
    expect(header("vendor", { value: "x".repeat(201), wordIds: [0] })).toMatchObject({ value: null, grounded: false });
  });

  it("treats null and blank values as not printed", () => {
    for (const value of [null, "", "  "]) expect(header("vendor", { value, wordIds: [0] })).toEqual({ raw: null, value: null, wordIds: [], grounded: null, candidates: [] });
  });

  it("leaves an ambiguous date to the person, and takes a clear one", () => {
    expect(header("issueDate", { value: "2026-04-03", wordIds: [id("03/04/2026")] })).toEqual({ raw: "2026-04-03", value: null, wordIds: [2], grounded: true, candidates: ["2026-04-03", "2026-03-04"] });
    expect(header("issueDate", { value: "2026-12-25", wordIds: [id("25/12/2026")] })).toMatchObject({ value: "2026-12-25", grounded: true, candidates: [] });
    expect(header("issueDate", { value: "2026-12-24", wordIds: [id("25/12/2026")] })).toMatchObject({ value: "2026-12-24", grounded: false });
  });

  it("stores a discount as positive although it is printed with a minus sign", () => {
    expect(header("discount", { value: "5000", wordIds: [id("-5.000")] })).toMatchObject({ value: 500_000, grounded: true });
    expect(header("tax", { value: "5000", wordIds: [id("-5.000")] })).toMatchObject({ grounded: false });
  });

  it("accepts a discount that the model copied with its minus sign, but no other negative amount", () => {
    expect(header("discount", { value: "-5.000", wordIds: [id("-5.000")] })).toMatchObject({ value: 500_000, grounded: true });
    for (const value of ["(5.000)", "5.000-", "−5.000"]) expect(header("discount", { value, wordIds: [id("-5.000")] }), value).toMatchObject({ value: 500_000 });
    expect(header("tax", { value: "-5.000", wordIds: [id("-5.000")] })).toMatchObject({ value: null, grounded: false });
  });

  it("never reads a dollar price with three decimals as thousands", () => {
    const fuel = makePage(["Fuel $3.499 $1,499"]);
    const unitPrice = (value: string, currency: "USD" | "IDR", wordId: number) => groundExtraction(aiAnswer({ currency: { value: currency, wordIds: [] }, lineItems: [{ description: none(), quantity: none(), unitPrice: { value, wordIds: [wordId] }, lineTotal: none() }] }), [fuel], "RECEIPT").lineItems[0]!.unitPrice;
    expect(unitPrice("3.499", "USD", 1)).toMatchObject({ value: null, grounded: false });
    expect(unitPrice("1,499", "USD", 2)).toMatchObject({ value: 149_900, grounded: true });
    expect(unitPrice("3.499", "IDR", 1)).toMatchObject({ value: 349_900 });
  });

  it("finds a date whose words are listed as year, month, day", () => {
    const dated = makePage(["Tanggal 18 Desember 2026"]);
    const issueDate = (wordIds: number[]) => groundExtraction(aiAnswer({ issueDate: { value: "2026-12-18", wordIds } }), [dated], "RECEIPT").fields.issueDate;
    expect(issueDate([3, 2, 1])).toMatchObject({ value: "2026-12-18", wordIds: [1, 2, 3], grounded: true });
    expect(issueDate([3, 1])).toMatchObject({ wordIds: [], grounded: false });
  });

  it("checks line items, including quantities and negative totals", () => {
    const line = (values: Partial<AiExtraction["lineItems"][number]>) => ground({ lineItems: [{ description: none(), quantity: none(), unitPrice: none(), lineTotal: none(), ...values }] }).lineItems[0]!;
    expect(line({ quantity: { value: "2", wordIds: [id("2")] } }).quantity).toMatchObject({ value: "2", grounded: true });
    expect(line({ quantity: { value: "1.5", wordIds: [id("1,5")] } }).quantity).toMatchObject({ value: "1.5", grounded: true });
    expect(line({ quantity: { value: "1.2345", wordIds: [id("1,5")] } }).quantity).toMatchObject({ value: null, grounded: false });
    expect(line({ lineTotal: { value: "-5000", wordIds: [id("-5.000")] } }).lineTotal).toMatchObject({ value: -500_000, grounded: true });
    expect(line({ unitPrice: { value: "15000.00", wordIds: [id("Rp"), id("15.000")] } }).unitPrice).toMatchObject({ value: 1_500_000, grounded: true });
  });

  it("needs a printed currency sign", () => {
    expect(ground({ currency: { value: "IDR", wordIds: [id("Rp")] } }).fields.currency).toMatchObject({ value: "IDR", grounded: true });
    expect(ground({ currency: { value: "USD", wordIds: [id("Rp")] } }).fields.currency).toMatchObject({ value: "USD", wordIds: [], grounded: false });
    expect(ground({ currency: { value: "IDR", wordIds: [] } }).fields.currency).toMatchObject({ grounded: false });
  });
});

describe("aiExtractionSchema", () => {
  it("refuses unknown keys, so a document cannot add a status or a flag", () => {
    expect(aiExtractionSchema.safeParse(aiAnswer()).success).toBe(true);
    expect(aiExtractionSchema.safeParse({ ...aiAnswer(), status: "APPROVED" }).success).toBe(false);
    expect(aiExtractionSchema.safeParse(aiAnswer({ vendor: { ...none(), grounded: true } as never })).success).toBe(false);
    expect(aiExtractionSchema.safeParse(null).success).toBe(false);
  });
});
