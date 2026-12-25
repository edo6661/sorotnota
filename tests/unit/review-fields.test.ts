import { describe, expect, it } from "vitest";
import { fieldOrder, flagStops, nextStop, parseInput, pickWord } from "@/features/review/fields";

describe("flag navigation", () => {
  const lines = [{ id: "x" }];
  it("visits required values first, then from top to bottom, each place once", () => {
    const stops = flagStops(
      [
        { code: "TOTAL_MISMATCH", level: "WARNING", path: "total" },
        { code: "UNGROUNDED", level: "WARNING", path: "total" },
        { code: "POSSIBLE_DUPLICATE", level: "WARNING", path: null },
        { code: "UNGROUNDED", level: "WARNING", path: "lineItems.x.quantity" },
        { code: "UNGROUNDED", level: "WARNING", path: "vendor" },
        { code: "MISSING_REQUIRED", level: "BLOCKING", path: "currency" },
      ],
      lines,
    );
    expect(stops).toEqual(["currency", "vendor", "lineItems.x.quantity", "total"]);
  });
  it("wraps around in both directions", () => {
    expect([nextStop(["a", "b"], "b", 1), nextStop(["a", "b"], "a", -1), nextStop(["a", "b"], "z", 1), nextStop(["a", "b"], null, -1), nextStop([], "a", 1)]).toEqual(["a", "b", "a", "b", null]);
  });
  it("follows the form from the vendor to the total", () => {
    expect([fieldOrder(lines)[0], fieldOrder(lines).at(-1)]).toEqual(["vendor", "total"]);
  });
});

describe("parseInput", () => {
  it("reads both number styles and refuses what it cannot store", () => {
    expect(parseInput("total", "1.500.000")).toEqual({ value: 150_000_000 });
    expect(parseInput("total", "$1,500.50")).toEqual({ value: 150_050 });
    expect(parseInput("total", "-5")).toEqual({ problem: "negative" });
    expect(parseInput("lineItems.x.lineTotal", "-5")).toEqual({ value: -500 });
    expect(parseInput("lineItems.x.quantity", "1,5")).toEqual({ value: "1.5" });
    expect(parseInput("lineItems.x.quantity", "1.2345")).toEqual({ problem: "quantity" });
    expect(parseInput("issueDate", "2026-02-30")).toEqual({ problem: "date" });
    expect(parseInput("vendor", "x".repeat(201))).toEqual({ problem: "long" });
    expect(parseInput("vendor", "  ")).toEqual({ value: null });
  });
});

describe("pickWord", () => {
  const word = (id: number, text: string) => ({ id, text, x: 0, y: 0, w: 1, h: 1 });
  it("reads a printed discount and quantity without their decoration", () => {
    expect(pickWord("discount", word(1, "-5.000"), [], [])).toEqual({ value: 500_000, wordIds: [1] });
    expect(pickWord("subtotal", word(1, "-5.000"), [], [])).toEqual({ problem: "negative" });
    expect(pickWord("lineItems.x.quantity", word(1, "2x"), [], [])).toEqual({ value: "2", wordIds: [1] });
  });
});
