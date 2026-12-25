import type { Word } from "@/shared/extraction";
import type { AiExtraction, AiField } from "@/worker/extraction/schema";
import type { WordPage } from "@/worker/words/types";

// one line per string, words get their ids in order
export function makePage(lines: string[]): WordPage {
  let id = 0;
  const words = lines.flatMap((line, row): Word[] => line.split(" ").map((text, column) => ({ id: id++, text, x: column * 900, y: 200 + row * 400, w: 800, h: 200 })));
  return { pageNumber: 1, width: 600, height: 800, words };
}

export const none = (): AiField => ({ value: null, wordIds: [] });

export function aiAnswer(values: Partial<AiExtraction> = {}): AiExtraction {
  return {
    documentType: "RECEIPT",
    vendor: none(),
    documentNumber: none(),
    issueDate: none(),
    dueDate: none(),
    currency: { value: null, wordIds: [] },
    subtotal: none(),
    discount: none(),
    tax: none(),
    serviceCharge: none(),
    total: none(),
    taxIncluded: null,
    lineItems: [],
    ...values,
  };
}
