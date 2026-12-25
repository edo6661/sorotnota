import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import type { AccuracyReport, TestDocument } from "@/shared/accuracy";
import { readStoredSamples } from "@/server/usecase/seed-samples";

const read = async <T>(file: string) => JSON.parse(await readFile(`evaluation/${file}`, "utf8")) as T;

it("has at least 40 mixed documents that are not the demo samples", async () => {
  const documents = await read<TestDocument[]>("dataset.json");
  expect(documents.length).toBeGreaterThanOrEqual(40);
  expect(documents.filter((document) => !existsSync(`evaluation/files/${document.file}`))).toEqual([]);
  const kinds = new Set(documents.map(({ capture, truth }) => `${capture === "digital" ? "digital" : "image"} ${truth.documentType} ${truth.currency}`));
  expect([...kinds].sort()).toEqual(["digital INVOICE IDR", "digital INVOICE USD", "image INVOICE IDR", "image INVOICE USD", "image RECEIPT IDR", "image RECEIPT USD"]);
  const samples = new Set((await readStoredSamples("samples")).map((sample) => sample.result.fields.vendor?.value));
  expect(documents.filter((document) => samples.has(document.truth.vendor as string))).toEqual([]);
});

it("never publishes a result of the mock rules", async () => {
  const report = await read<AccuracyReport | null>("results.json");
  expect(report?.model).not.toBe("mock-rules");
});
