import { GoogleGenAI } from "@google/genai";
import { CURRENCIES, DOCUMENT_TYPES } from "@/shared/vocabulary";
import { promptInput, SYSTEM_PROMPT } from "./prompt";
import type { ExtractionProvider } from "./provider";

const wordIds = { type: "array", items: { type: "integer" } };
const object = (properties: Record<string, unknown>) => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });
const text = object({ value: { type: ["string", "null"] }, wordIds });

// tells the model the shape; the answer is still checked against aiExtractionSchema
export const RESPONSE_SCHEMA = object({
  documentType: { type: "string", enum: [...DOCUMENT_TYPES, "OTHER"] },
  vendor: text,
  documentNumber: text,
  issueDate: text,
  dueDate: text,
  currency: object({ value: { type: ["string", "null"], enum: [...CURRENCIES, null] }, wordIds }),
  subtotal: text,
  discount: text,
  tax: text,
  serviceCharge: text,
  total: text,
  taxIncluded: { type: ["boolean", "null"] },
  lineItems: { type: "array", items: object({ description: text, quantity: text, unitPrice: text, lineTotal: text }) },
});

export function createGeminiProvider(options: { apiKey: string; model: string; baseUrl?: string }): ExtractionProvider {
  const client = new GoogleGenAI({ apiKey: options.apiKey, httpOptions: { baseUrl: options.baseUrl } });
  return {
    model: options.model,
    async extract(pages, pictures, signal) {
      const answer = await client.interactions.create(
        {
          model: options.model,
          // the document must not stay with the provider
          store: false,
          // a long answer must not trigger extra requests that our quota never sees
          automatic_continuation: false,
          system_instruction: SYSTEM_PROMPT,
          input: [
            { type: "text", text: promptInput(pages) },
            ...pictures.flatMap(({ pageNumber, jpeg }) => [{ type: "text" as const, text: `Picture of page ${pageNumber}:` }, { type: "image" as const, data: jpeg.toString("base64"), mime_type: "image/jpeg" as const }]),
          ],
          response_format: { type: "text", mime_type: "application/json", schema: RESPONSE_SCHEMA },
        },
        // our own loop counts and pays for every call, so the client must not repeat one
        { signal, maxRetries: 0 },
      );
      return { data: parseJson(answer.output_text), inputTokens: answer.usage?.total_input_tokens ?? 0, outputTokens: answer.usage?.total_output_tokens ?? 0 };
    },
  };
}

// broken JSON is an invalid answer like any other, so the schema check reports it
function parseJson(value: string | undefined): unknown {
  try {
    return JSON.parse(value ?? "");
  } catch {
    return null;
  }
}
