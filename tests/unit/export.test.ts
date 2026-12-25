import { describe, expect, it } from "vitest";
import { textCell, toCsv, toJson, type ExportDocument } from "@/server/domain/export";

const document: ExportDocument = {
  id: "d1", originalFilename: "=cmd.pdf", documentType: "RECEIPT",
  fields: { vendor: 'Toko "Maju", Jaya', documentNumber: "-12", issueDate: "2026-12-01", dueDate: null, currency: "IDR", subtotal: 150_000_000, discount: null, tax: 5, serviceCharge: null, total: 150_000_005, taxIncluded: false },
  lineItems: [
    { id: "a", extractionIndex: 0, description: "Kopi\nbesar", quantity: "1.5", unitPrice: 100, lineTotal: 150, sources: {} },
    { id: "b", extractionIndex: 1, description: "@diskon", quantity: null, unitPrice: null, lineTotal: -500, sources: {} },
  ],
};

describe("textCell", () => {
  it("stops spreadsheets from running text as a formula", () => {
    expect(["=1+1", "+62", "-5", "@x", "\tx", "\rx", "a=b", "", null].map(textCell)).toEqual(["'=1+1", "'+62", "'-5", "'@x", "'\tx", `"'\rx"`, "a=b", "", ""]);
    expect(textCell('=HYPERLINK("x","y")')).toBe(`"'=HYPERLINK(""x"",""y"")"`);
  });
});

describe("toCsv", () => {
  it("writes one row per line with exact decimals and untouched negative amounts", () => {
    const csv = toCsv([document]);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    const header = `d1,'=cmd.pdf,RECEIPT,"Toko ""Maju"", Jaya",'-12,2026-12-01,,IDR,1500000.00,,0.05,false,,1500000.05`;
    expect(csv.split("\r\n").slice(1)).toEqual([`${header},1,"Kopi\nbesar",1.5,1.00,1.50`, `${header},2,'@diskon,,,-5.00`, ""]);
  });
  it("keeps a document without lines, and the same number of columns everywhere", () => {
    const rows = toCsv([{ ...document, lineItems: [], fields: { ...document.fields, vendor: "Toko" } }]).trimEnd().split("\r\n");
    expect(rows).toHaveLength(2);
    expect(rows.map((row) => row.split(",").length)).toEqual([19, 19]);
  });
});

describe("toJson", () => {
  it("keeps values as typed, with decimals as text", () => {
    const { documents } = JSON.parse(toJson([document]));
    expect(documents[0]).toMatchObject({ fileName: "=cmd.pdf", documentNumber: "-12", total: "1500000.05", discount: null, taxIncluded: false, lineItems: [{ quantity: "1.5", lineTotal: "1.50" }, { description: "@diskon", lineTotal: "-5.00" }] });
  });
});
