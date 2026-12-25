import { expect, it } from "vitest";
import { isIsoDate, parseDates } from "@/shared/dates";

it.each([
  ["2026-03-04", ["2026-03-04"]],
  ["03/04/2026", ["2026-04-03", "2026-03-04"]],
  ["25/12/2026", ["2026-12-25"]],
  ["12/25/2026", ["2026-12-25"]],
  ["05-05-26", ["2026-05-05"]],
  ["17 Agustus 2026", ["2026-08-17"]],
  ["1 Mei 2026", ["2026-05-01"]],
  ["31 Des 2026", ["2026-12-31"]],
  ["March 4, 2026", ["2026-03-04"]],
  ["4th Oct 2026", ["2026-10-04"]],
  ["Tanggal: 09.02.2026 14:20", ["2026-02-09", "2026-09-02"]],
  ["31/02/2026", []],
  ["INV-2026-001", []],
  ["1.500.000", []],
])("reads %s", (text, expected) => {
  expect(parseDates(text)).toEqual(expected);
});

it("accepts only real calendar dates", () => {
  expect(["2028-02-29", "2026-02-29", "2026-2-9", "2026-13-01", "26-01-01"].map(isIsoDate)).toEqual([true, false, false, false, false]);
});
