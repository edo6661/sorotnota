import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { inspectFile } from "@/server/files/inspect";
import { readStoredSamples } from "@/server/usecase/seed-samples";
import type { ExtractedField, LineFieldKey } from "@/shared/extraction";
import { validate, type HeaderValues } from "@/shared/validation";

const samples = await readStoredSamples("samples");

const sourcesOf = (fields: Partial<Record<string, ExtractedField>>) => Object.fromEntries(Object.entries(fields).map(([key, field]) => [key, { origin: "AI" as const, ...field! }]));

describe.each(samples)("sample $key", (sample) => {
  const { fields, lineItems, documentType } = sample.result;

  it("belongs to its file", async () => {
    const bytes = new Uint8Array(await readFile(`samples/files/${sample.originalFilename}`));
    expect(createHash("sha256").update(bytes).digest("hex")).toBe(sample.sha256);
    expect({ byteSize: bytes.byteLength, ...(await inspectFile(bytes)) }).toEqual({ byteSize: sample.byteSize, mimeType: sample.mimeType, pageCount: sample.pageCount });
    expect(sample.pages).toHaveLength(sample.pageCount);
    expect(documentType).toBe(sample.documentType);
    expect(fields.currency?.value).toBe(sample.currency);
  });

  it("points only at words that exist", () => {
    const words = new Set(sample.pages.flatMap((page) => page.words.map((word) => word.id)));
    const cited = [fields, ...lineItems].flatMap((group) => Object.values(group).flatMap((field) => field.wordIds));
    expect(cited.length).toBeGreaterThan(10);
    expect(cited.filter((id) => !words.has(id))).toEqual([]);
  });

  it("is flagged exactly when the gallery says so", () => {
    const values = Object.fromEntries(Object.entries(fields).map(([key, field]) => [key, field.value]));
    const flags = validate({
      fields: { ...(values as HeaderValues), taxIncluded: fields.taxIncluded?.value === true },
      sources: sourcesOf(fields),
      lineItems: lineItems.map((line, index) => {
        const value = (key: LineFieldKey) => line[key]?.value ?? null;
        return { id: String(index), description: value("description") as string | null, quantity: value("quantity") as string | null, unitPrice: value("unitPrice") as number | null, lineTotal: value("lineTotal") as number | null, sources: sourcesOf(line) };
      }),
      possibleDuplicate: false,
    });
    expect(flags.length > 0, JSON.stringify(flags)).toBe(sample.hasIssues);
  });
});
