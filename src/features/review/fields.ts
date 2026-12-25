import { isIsoDate, parseDates } from "@/shared/dates";
import { hasCurrencyMark } from "@/shared/currency";
import type { Value } from "@/shared/correct";
import type { LineItem } from "@/shared/documents";
import type { HeaderFieldKey, LineFieldKey, Word } from "@/shared/extraction";
import { MAX_LENGTH, normalizeText } from "@/shared/limits";
import { parseMoney } from "@/shared/money";
import { normalizeQuantity } from "@/shared/quantity";
import type { Flag } from "@/shared/validation";
import { CURRENCIES } from "@/shared/vocabulary";
import { parsePath } from "./active-source";

export type FieldKind = "text" | "date" | "currency" | "amount" | "quantity" | "boolean";
const KINDS: Record<HeaderFieldKey | LineFieldKey, FieldKind> = {
  vendor: "text",
  documentNumber: "text",
  issueDate: "date",
  dueDate: "date",
  currency: "currency",
  subtotal: "amount",
  discount: "amount",
  tax: "amount",
  serviceCharge: "amount",
  total: "amount",
  taxIncluded: "boolean",
  description: "text",
  quantity: "quantity",
  unitPrice: "amount",
  lineTotal: "amount",
};

export type Problem = "amount" | "negative" | "quantity" | "date" | "twoDates" | "currency" | "long";
export type Parsed = { value: Value } | { problem: Problem };

export const HEADER_ORDER = ["vendor", "documentNumber", "issueDate", "currency", "dueDate"] as const;
export const LINE_ORDER = ["description", "quantity", "unitPrice", "lineTotal"] as const;
export const AMOUNT_ORDER = ["subtotal", "discount", "tax", "serviceCharge", "taxIncluded", "total"] as const;

export function kindOf(path: string): FieldKind {
  const field = parsePath(path);
  return field ? KINDS[field.key] : "text";
}

// reads what a person typed; an empty field is a value too
export function parseInput(path: string, text: string): Parsed {
  if (text.trim() === "") return { value: null };
  const field = parsePath(path);
  const kind = kindOf(path);
  if (kind === "amount") {
    const value = parseMoney(text);
    if (value === null) return { problem: "amount" };
    // only lines may be negative
    return value < 0 && field?.kind === "header" ? { problem: "negative" } : { value };
  }
  if (kind === "quantity") {
    const value = normalizeQuantity(text);
    return value === null ? { problem: "quantity" } : { value };
  }
  if (kind === "date") return isIsoDate(text) ? { value: text } : { problem: "date" };
  if (kind === "currency") return CURRENCIES.some((currency) => currency === text) ? { value: text } : { problem: "currency" };
  const limit = field?.key === "vendor" || field?.key === "documentNumber" || field?.key === "description" ? MAX_LENGTH[field.key] : MAX_LENGTH.description;
  const value = normalizeText(text, limit);
  return value === undefined ? { problem: "long" } : { value };
}

export type Picked = { value: Value; wordIds: number[] } | { problem: Problem };

// a date is often printed as several words, so the neighbours of the clicked word are tried as well
function pickDate(word: Word, words: Word[]): Picked {
  const at = words.findIndex((candidate) => candidate.id === word.id);
  for (const size of [1, 2, 3]) {
    for (let start = at - size + 1; start <= at; start += 1) {
      const group = words.slice(Math.max(0, start), start + size);
      if (start < 0 || group.length < size) continue;
      const read = (items: Word[]) => parseDates(items.map((item) => item.text).join(" "));
      // a date that is complete without the clicked word belongs to its neighbours
      if (read(group.filter((item) => item.id !== word.id)).length > 0) continue;
      const dates = read(group);
      if (dates.length === 1) return { value: dates[0]!, wordIds: group.map((item) => item.id) };
      if (dates.length === 2) return { problem: "twoDates" };
    }
  }
  return { problem: "date" };
}

// `earlier` holds the words already chosen for this field since it became active; text can be put together from several
export function pickWord(path: string, word: Word, words: Word[], earlier: Word[]): Picked {
  const kind = kindOf(path);
  if (kind === "date") return pickDate(word, words);
  if (kind === "currency") {
    const value = CURRENCIES.find((currency) => hasCurrencyMark(word.text, currency));
    return value ? { value, wordIds: [word.id] } : { problem: "currency" };
  }
  const chosen = kind === "text" ? [...earlier.filter((item) => item.id !== word.id), word] : [word];
  let text = chosen.map((item) => item.text).join(" ");
  if (kind === "quantity") text = text.replace(/^x|(?:x|pcs|@)$/i, "");
  let parsed = parseInput(path, text);
  // a discount is stored as a positive amount but often printed with a minus sign
  if (path === "discount" && "problem" in parsed && parsed.problem === "negative") parsed = { value: Math.abs(parseMoney(text)!) };
  return "problem" in parsed ? parsed : { value: parsed.value, wordIds: chosen.map((item) => item.id) };
}

export function fieldOrder(lines: Pick<LineItem, "id">[]): string[] {
  return [...HEADER_ORDER, ...lines.flatMap((line) => LINE_ORDER.map((key) => `lineItems.${line.id}.${key}`)), ...AMOUNT_ORDER];
}

// places to visit for a check: required values first, then from top to bottom, each place once
export function flagStops(flags: Flag[], lines: Pick<LineItem, "id">[]): string[] {
  const position = new Map(fieldOrder(lines).map((path, index) => [path, index]));
  const sorted = flags
    .filter((flag): flag is Flag & { path: string } => flag.path !== null)
    .sort((a, b) => Number(b.level === "BLOCKING") - Number(a.level === "BLOCKING") || (position.get(a.path) ?? 0) - (position.get(b.path) ?? 0));
  return [...new Set(sorted.map((flag) => flag.path))];
}

export function nextStop(stops: string[], current: string | null, direction: 1 | -1): string | null {
  if (stops.length === 0) return null;
  const index = current === null ? -1 : stops.indexOf(current);
  if (index === -1) return (direction === 1 ? stops[0] : stops.at(-1)) ?? null;
  return stops[(index + direction + stops.length) % stops.length] ?? null;
}
