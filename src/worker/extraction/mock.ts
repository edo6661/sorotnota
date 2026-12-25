import { parseDates } from "@/shared/dates";
import { parseMoney } from "@/shared/money";
import { normalizeQuantity } from "@/shared/quantity";
import type { Word } from "@/shared/extraction";
import type { WordPage } from "../words/types";
import type { ExtractionProvider } from "./provider";
import type { AiExtraction, AiField } from "./schema";

const NONE: AiField = { value: null, wordIds: [] };
const LABELS = {
  subtotal: /^sub\s?-?total/i,
  discount: /^(diskon|discount|potongan)/i,
  tax: /^(ppn|pajak|pb1|tax|vat|sales tax)/i,
  serviceCharge: /^(service|biaya layanan|layanan)/i,
  total: /^(grand total|total)/i,
} as const;

type Line = Word[];

function linesOf(pages: WordPage[]): Line[] {
  return pages.flatMap(({ words }) => {
    const lines: Line[] = [];
    for (const word of [...words].sort((a, b) => a.y + a.h / 2 - (b.y + b.h / 2))) {
      const middle = word.y + word.h / 2;
      const line = lines.at(-1);
      if (line && middle < line[0]!.y + line[0]!.h) line.push(word);
      else lines.push([word]);
    }
    return lines.map((line) => line.sort((a, b) => a.x - b.x));
  });
}

const textOf = (words: Word[]) => words.map((word) => word.text).join(" ");
const field = (value: string | null, words: Word[]): AiField => (value === null ? NONE : { value, wordIds: words.map((word) => word.id) });
const decimal = (minor: number) => (minor / 100).toFixed(2);

// the shortest end of the line that reads as one amount, with its currency sign
function lastAmount(line: Line): { words: Word[]; minor: number } | null {
  const last = line.at(-1);
  if (!last || parseMoney(last.text) === null) return null;
  const before = line.at(-2);
  const words = before && /^-?(rp\.?|idr|usd|\$)$/i.test(before.text) ? [before, last] : [last];
  const minor = parseMoney(textOf(words));
  return minor === null ? null : { words, minor };
}

function readItem(line: Line): AiExtraction["lineItems"][number] | null {
  const total = lastAmount(line);
  if (!total) return null;
  let rest = line.slice(0, -total.words.length);
  const price = lastAmount(rest);
  if (price) rest = rest.slice(0, -price.words.length);
  const quantity = price ? rest.at(-1) : undefined;
  const count = quantity ? normalizeQuantity(quantity.text.replace(/x$/i, "")) : null;
  if (count !== null) rest = rest.slice(0, -1);
  if (!/\p{L}{2}/u.test(textOf(rest))) return null;
  return { description: field(textOf(rest), rest), quantity: count === null ? NONE : field(count, [quantity!]), unitPrice: price ? field(decimal(price.minor), price.words) : NONE, lineTotal: field(decimal(total.minor), total.words) };
}

// a fixed set of label rules for tests and local work without an API key; it says nothing about the accuracy of the real model
export function readWithRules(pages: WordPage[]): AiExtraction {
  const lines = linesOf(pages);
  const all = lines.flat();
  const amounts: Partial<Record<keyof typeof LABELS, AiField>> = {};
  let firstSummary = lines.length;
  lines.forEach((line, index) => {
    const amount = lastAmount(line);
    if (!amount) return;
    for (const [key, label] of Object.entries(LABELS) as [keyof typeof LABELS, RegExp][]) {
      if (!label.test(textOf(line))) continue;
      amounts[key] ??= field(decimal(Math.abs(amount.minor)), amount.words);
      firstSummary = Math.min(firstSummary, index);
      return;
    }
  });
  const dated = lines.flatMap((line) => {
    for (const size of [1, 3]) {
      for (let start = 0; start + size <= line.length; start++) {
        const words = line.slice(start, start + size);
        const [date] = parseDates(textOf(words));
        if (date) return [{ due: /jatuh tempo|due/i.test(textOf(line)), field: field(date, words) }];
      }
    }
    return [];
  });
  const number = all.find((word) => /\d/.test(word.text) && /^[A-Z]{2,}[-/][\w/-]*\d$/i.test(word.text));
  const sign = all.find((word) => /^-?(rp|idr|\$|usd)/i.test(word.text));
  const known = Object.keys(amounts).length > 0;
  if (!known) return { documentType: "OTHER", vendor: NONE, documentNumber: NONE, issueDate: NONE, dueDate: NONE, currency: { value: null, wordIds: [] }, subtotal: NONE, discount: NONE, tax: NONE, serviceCharge: NONE, total: NONE, taxIncluded: null, lineItems: [] };
  const text = textOf(all);
  return {
    documentType: /invoice|faktur/i.test(text) ? "INVOICE" : "RECEIPT",
    vendor: lines[0] ? field(textOf(lines[0]), lines[0]) : NONE,
    documentNumber: number ? field(number.text, [number]) : NONE,
    issueDate: dated.find((entry) => !entry.due)?.field ?? NONE,
    dueDate: dated.find((entry) => entry.due)?.field ?? NONE,
    currency: sign ? { value: /^-?(rp|idr)/i.test(sign.text) ? "IDR" : "USD", wordIds: [sign.id] } : { value: null, wordIds: [] },
    subtotal: amounts.subtotal ?? NONE,
    discount: amounts.discount ?? NONE,
    tax: amounts.tax ?? NONE,
    serviceCharge: amounts.serviceCharge ?? NONE,
    total: amounts.total ?? NONE,
    taxIncluded: /termasuk (ppn|pajak)|tax included|incl/i.test(text),
    lineItems: lines.slice(1, firstSummary).flatMap((line) => (parseDates(textOf(line)).length > 0 ? [] : (readItem(line) ?? []))),
  };
}

export function createMockProvider(): ExtractionProvider {
  return { model: "mock-rules", extract: async (pages) => ({ data: readWithRules(pages), inputTokens: 0, outputTokens: 0 }) };
}
