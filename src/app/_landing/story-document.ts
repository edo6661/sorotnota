import { toCsv } from "@/server/domain/export";
import type { StoredSample } from "@/server/usecase/seed-samples";
import type { GallerySample } from "@/features/landing/sample-gallery";
import type { StoryData } from "@/features/landing/story";
import type { HeaderFieldKey } from "@/shared/extraction";
import { expectedTotal, type HeaderValues } from "@/shared/validation";
import { mergeWords, type Box } from "@/features/review/viewer/geometry";
import stored from "../../../samples/samples.json";

const samples = stored as unknown as StoredSample[];

export const gallery: GallerySample[] = samples.map(({ key, documentType, currency, pages }) => ({ key, documentType, currency, width: Math.round(pages[0]!.width), height: Math.round(pages[0]!.height) }));

// the receipt whose printed total does not match its parts
export const STORY_KEY = "wrong-total-receipt";

export function readStory(): StoryData {
  const sample = samples.find((entry) => entry.key === STORY_KEY);
  const page = sample?.pages[0];
  if (!sample || !page) throw new Error("the landing sample is missing");
  const { fields, lineItems } = sample.result;
  const values = { ...Object.fromEntries(Object.entries(fields).map(([key, field]) => [key, field.value])), taxIncluded: fields.taxIncluded?.value === true } as HeaderValues;
  const corrected = { ...values, total: expectedTotal(values) };

  const marksOf = (key: HeaderFieldKey): Box[] => mergeWords(page.words.filter((word) => fields[key]?.wordIds.includes(word.id)), page.width / page.height);

  const lines = lineItems.map((line, index) => ({
    id: String(index), extractionIndex: index, sources: {},
    description: line.description?.value as string, quantity: line.quantity?.value as string, unitPrice: line.unitPrice?.value as number, lineTotal: line.lineTotal?.value as number,
  }));
  // the real export writer; this sample has no cell that needs quotes, so commas separate the cells
  const csv = toCsv([{ id: STORY_KEY, originalFilename: sample.originalFilename, documentType: sample.documentType, fields: corrected, lineItems: lines }]).slice(1).trim().split("\r\n").map((row) => row.split(","));
  return { values, corrected, marksOf, csv, aspect: page.width / page.height, image: `/samples/${STORY_KEY}.webp` };
}
