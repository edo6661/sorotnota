import { describe, expect, it } from "vitest";
import { formatMoney, MAX_AMOUNT_MINOR, parseMoney, toPlainDecimal } from "@/shared/money";
import { normalizeQuantity } from "@/shared/quantity";

describe("parseMoney", () => {
  it.each([
    ["Rp 1.500.000,00", 150_000_000],
    ["Rp1.500.000", 150_000_000],
    ["Rp. 28.000", 2_800_000],
    ["1.500.000,5", 150_000_050],
    ["1.500,-", 150_000],
    ["Rp 28.000,--", 2_800_000],
    ["-1.500,-", -150_000],
    ["$1,500.00", 150_000],
    ["1,500.00", 150_000],
    ["US$ 12.38", 1_238],
    ["1500000", 150_000_000],
    ["1.500", 150_000],
    ["1,500", 150_000],
    ["3.75", 375],
    ["3,75", 375],
    ["0.10", 10],
    ["0", 0],
    ["-$53.40", -5_340],
    ["-Rp 5.000", -500_000],
    ["(25.00)", -2_500],
    ["25.00-", -2_500],
    ["-0", 0],
    // a value that floating point cannot hold exactly
    ["1,234,567.89", 123_456_789],
  ])("reads %s", (text, expected) => {
    expect(parseMoney(text)).toBe(expected);
  });

  it.each(["", "abc", "12 abc", "1.50.000", "1.500.00", "1,500,00", "1.5000", "12.345.67", "1.234,567", "0.500", "1..5", ".5", "Rp", "12/11/2026", "100.000.000.001"])("refuses %j", (text) => {
    expect(parseMoney(text)).toBeNull();
  });

  it("accepts exactly the largest amount", () => {
    expect(parseMoney("100.000.000.000")).toBe(MAX_AMOUNT_MINOR);
  });
});

describe("formatMoney", () => {
  it.each([
    [150_000_000, "IDR", "Rp 1.500.000"],
    [150_000_050, "IDR", "Rp 1.500.000,50"],
    [-500_000, "IDR", "-Rp 5.000"],
    [150_000, "USD", "$1,500.00"],
    [5, "USD", "$0.05"],
    [-5_340, "USD", "-$53.40"],
    [123_456_789, null, "1,234,567.89"],
  ] as const)("shows %d %s as %s", (minor, currency, expected) => {
    expect(formatMoney(minor, currency)).toBe(expected);
    expect(parseMoney(expected)).toBe(minor);
  });

  it("writes plain decimals for export", () => {
    expect([150_000_000, -5, 0].map(toPlainDecimal)).toEqual(["1500000.00", "-0.05", "0.00"]);
  });
});

describe("normalizeQuantity", () => {
  it.each([["2", "2"], ["1.5", "1.5"], ["1,5", "1.5"], ["1.5000", "1.5"], ["0.125", "0.125"], ["007", "7"], ["0", "0"], ["3.000", "3"], ["999999999.999", "999999999.999"]])("%s becomes %s", (text, expected) => {
    expect(normalizeQuantity(text)).toBe(expected);
  });
  it.each(["1.2345", "-1", "", "1e3", "1.2.3", "1000000000", "two"])("refuses %j", (text) => {
    expect(normalizeQuantity(text)).toBeNull();
  });
});
