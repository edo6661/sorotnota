import { z } from "zod";
import { isIsoDate } from "./dates";
import { MAX_LINE_ITEMS } from "./documents";
import { HEADER_FIELD_KEYS, LINE_FIELD_KEYS } from "./extraction";
import { MAX_LENGTH, normalizeText } from "./limits";
import { MAX_AMOUNT_MINOR } from "./money";
import { normalizeQuantity } from "./quantity";
import { FLAG_CODES } from "./validation";
import { CURRENCIES } from "./vocabulary";

const MAX_WORDS_PER_VALUE = 500;
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const MAX_CONFIRMED = 1_000;

// checked as one value: an error per number would let one request report hundreds of thousands of them
const isWordIds = (ids: unknown): ids is number[] => Array.isArray(ids) && ids.length <= MAX_WORDS_PER_VALUE && ids.every((id) => Number.isSafeInteger(id) && id >= 0);
const wordIds = z
  .custom<number[]>(isWordIds)
  .transform((ids) => [...new Set(ids)])
  .optional();
// `wordIds` holds the words a person clicked; where a value came from is always decided by the server
const edit = <T extends z.ZodType>(value: T) => z.strictObject({ value, wordIds }).optional();

const text = (maxLength: number) =>
  z
    .string()
    .nullable()
    .transform((raw, context) => {
      const value = raw === null ? null : normalizeText(raw, maxLength);
      if (value !== undefined) return value;
      context.addIssue({ code: "custom", message: "too long" });
      return z.NEVER;
    });
const quantity = z
  .string()
  .nullable()
  .transform((raw, context) => {
    if (raw === null) return null;
    const value = normalizeQuantity(raw);
    if (value !== null) return value;
    context.addIssue({ code: "custom", message: "not a quantity" });
    return z.NEVER;
  });
const date = z.string().refine(isIsoDate).nullable();
const headerAmount = z.int().min(0).max(MAX_AMOUNT_MINOR).nullable();
// discount lines are negative
const lineAmount = z.int().min(-MAX_AMOUNT_MINOR).max(MAX_AMOUNT_MINOR).nullable();
const revision = z.int().min(0);

const fields = z.strictObject({
  vendor: edit(text(MAX_LENGTH.vendor)),
  documentNumber: edit(text(MAX_LENGTH.documentNumber)),
  issueDate: edit(date),
  dueDate: edit(date),
  currency: edit(z.enum(CURRENCIES).nullable()),
  subtotal: edit(headerAmount),
  discount: edit(headerAmount),
  tax: edit(headerAmount),
  serviceCharge: edit(headerAmount),
  total: edit(headerAmount),
  taxIncluded: edit(z.boolean()),
});

const lineItem = z.strictObject({
  id: z.uuid().toLowerCase(),
  description: edit(text(MAX_LENGTH.description)),
  quantity: edit(quantity),
  unitPrice: edit(lineAmount),
  lineTotal: edit(lineAmount),
});

export const correctionSchema = z.strictObject({
  revision,
  fields: fields.optional(),
  // the full list in its new order; a line that is missing is deleted
  lineItems: z
    .array(lineItem)
    .max(MAX_LINE_ITEMS)
    .refine((lines) => new Set(lines.map((line) => line.id)).size === lines.length)
    .optional(),
});
export const revisionSchema = z.strictObject({ revision });
export const approvalSchema = z.strictObject({
  revision,
  confirmedWarnings: z.array(z.strictObject({ code: z.enum(FLAG_CODES), path: z.string().max(100).nullable() })).max(MAX_CONFIRMED),
});

export type CorrectionInput = z.input<typeof correctionSchema>;
export type Correction = z.output<typeof correctionSchema>;
export type LineEdit = NonNullable<Correction["lineItems"]>[number];
export type Approval = z.output<typeof approvalSchema>;

// turns a schema path such as ["lineItems", 3, "quantity", "value"] into the field path that the form uses
export function fieldPath(path: PropertyKey[], body: unknown): string | null {
  const [root, second, third] = path;
  if (root === "fields") return HEADER_FIELD_KEYS.find((key) => key === second) ?? null;
  if (root !== "lineItems") return null;
  const key = LINE_FIELD_KEYS.find((candidate) => candidate === third);
  // plain lookups, because this runs for every error of a request
  const id: unknown = (body as { lineItems?: { id?: unknown }[] } | null)?.lineItems?.[Number(second)]?.id;
  return key && typeof id === "string" && UUID.test(id) ? `lineItems.${id.toLowerCase()}.${key}` : "lineItems";
}
