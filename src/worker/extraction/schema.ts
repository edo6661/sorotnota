import { z } from "zod";
import { DOCUMENT_TYPES, CURRENCIES } from "@/shared/vocabulary";

const field = <T extends z.ZodType>(value: T) => z.strictObject({ value: value.nullable(), wordIds: z.array(z.number().int()) });
const text = field(z.string());

const lineItem = z.strictObject({ description: text, quantity: text, unitPrice: text, lineTotal: text });

// unknown keys are refused: a document must not be able to add anything to the result
export const aiExtractionSchema = z.strictObject({
  documentType: z.enum([...DOCUMENT_TYPES, "OTHER"]),
  vendor: text,
  documentNumber: text,
  issueDate: text,
  dueDate: text,
  currency: field(z.enum(CURRENCIES)),
  subtotal: text,
  discount: text,
  tax: text,
  serviceCharge: text,
  total: text,
  taxIncluded: z.boolean().nullable(),
  lineItems: z.array(lineItem),
});

export type AiExtraction = z.infer<typeof aiExtractionSchema>;
export type AiField = z.infer<typeof text>;
