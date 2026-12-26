import type { ExtractedField, ExtractionResult, LineFieldKey, Word } from "@/shared/extraction";
import { hasCurrencyMark } from "@/shared/currency";
import { isIsoDate, parseDates } from "@/shared/dates";
import { cleanText, MAX_LENGTH, normalizeText } from "@/shared/limits";
import { MAX_AMOUNT_MINOR, parseMoney } from "@/shared/money";
import { normalizeQuantity } from "@/shared/quantity";
import type { DocumentType } from "@/shared/vocabulary";
import type { WordPage } from "../words/types";
import type { AiExtraction, AiField } from "./schema";

const NOT_PRINTED: ExtractedField = { raw: null, value: null, wordIds: [], grounded: null, candidates: [] };

// punctuation is ignored except between digits, where "1.5" and "15" are different
const comparable = (text: string) =>
  text
    .toLowerCase()
    .normalize("NFKC")
    .replace(/(?<=\p{N})[^\p{L}\p{N}\s]+(?=\p{N})/gu, "\u0000")
    .replace(/[^\p{L}\p{N}\u0000]/gu, "");
const oneNumber = (words: Word[]) => words.filter((word) => /\d/.test(word.text)).length === 1;

// the model only points at words; whether they contain the value is decided here
export function groundExtraction(ai: AiExtraction, pages: WordPage[], documentType: DocumentType): ExtractionResult {
  const byId = new Map(pages.flatMap((page) => page.words.map((word) => [word.id, { word, page: page.pageNumber }] as const)));

  const sameLine = (a: Word, b: Word) => Math.abs(a.y + a.h / 2 - b.y - b.h / 2) < Math.max(a.h, b.h) / 2;
  // a wrapped line holds nothing else; otherwise it is the next item, not the rest of this one
  const endsLine = (word: Word) => {
    const next = byId.get(word.id + 1);
    return !next || next.page !== byId.get(word.id)!.page || !sameLine(word, next.word);
  };

  // one stretch of print: words in reading order on one page, where a wrapped line starts below the first word
  function printed(wordIds: number[], wrapped = false): Word[] | null {
    const found = wordIds.map((id) => byId.get(id));
    const words: Word[] = [];
    let first: Word | undefined;
    let jumped = false;
    for (const entry of found) {
      if (!entry || entry.page !== found[0]!.page) return null;
      const { word } = entry;
      const previous = words.at(-1);
      if (previous && word.id !== previous.id + 1) {
        const below = word.y >= previous.y + previous.h / 2 && word.y - previous.y < 3 * previous.h;
        if (!wrapped || word.id < previous.id || !below || Math.abs(word.x - first!.x) > 300) return null;
        if (jumped && !endsLine(previous)) return null;
        jumped = true;
      }
      first ??= word;
      words.push(word);
    }
    if (words.length === 0 || (jumped && !endsLine(words.at(-1)!))) return null;
    return words;
  }
  const read = (words: Word[]) => words.map((word) => word.text).join(" ");

  // `parse` gives the typed value, or undefined when it cannot be stored
  function check<T extends string | number>(field: AiField, parse: (text: string) => T | undefined, matches: (value: T, text: string, words: Word[]) => boolean, wrapped = false): ExtractedField {
    // control characters cannot be stored and are never part of a value
    const raw = cleanText(field.value ?? "");
    if (raw === "") return NOT_PRINTED;
    const value = parse(raw);
    if (value === undefined) return { raw, value: null, wordIds: [], grounded: false, candidates: [] };
    const words = printed(field.wordIds, wrapped);
    const grounded = words !== null && matches(value, read(words), words);
    return { raw, value, wordIds: grounded ? field.wordIds : [], grounded, candidates: [] };
  }

  const text = (field: AiField, maxLength: number) => check(field, (raw) => normalizeText(raw, maxLength) ?? undefined, (value, source) => comparable(value) !== "" && comparable(value) === comparable(source), true);

  function amount(raw: string, signed: boolean): number | undefined {
    // the model copies the print, because it makes mistakes when it rewrites "450.000"; parseMoney refuses anything unclear
    const minor = parseMoney(raw);
    // fuel and unit prices such as "$3.499" have three decimals, which look like Indonesian thousands
    if (ai.currency.value === "USD" && /^\D*\d+\.\d{3}\D*$/.test(raw)) return undefined;
    if (minor === null || minor > MAX_AMOUNT_MINOR || (minor < 0 && !signed)) return undefined;
    return minor;
  }
  // two numbers side by side must never read as one larger amount
  const amountIn = (source: string, words: Word[]) => (oneNumber(words) ? parseMoney(source.replace(/(?<=\d)[.,;:]$/, "")) : null);
  const positive = (minor: number | undefined) => minor && Math.abs(minor);
  // a discount is stored as a positive amount but often printed with a minus sign
  const headerMoney = (field: AiField, ignoreSign = false) =>
    check(field, (raw) => (ignoreSign ? positive(amount(raw, true)) : amount(raw, false)), (value, source, words) => {
      const found = amountIn(source, words);
      return found !== null && (ignoreSign ? Math.abs(found) : found) === value;
    });
  const lineMoney = (field: AiField) => check(field, (raw) => amount(raw, true), (value, source, words) => amountIn(source, words) === value);

  const quantity = (field: AiField) =>
    check(field, (raw) => normalizeQuantity(raw) ?? undefined, (value, source) => {
      const numbers = source.match(/\d+(?:[.,]\d+)*/g) ?? [];
      if (numbers.length !== 1) return false;
      const minor = parseMoney(numbers[0]!);
      // "1.000" can mean one or one thousand; then nothing is claimed
      const readings = new Set([normalizeQuantity(numbers[0]!), minor === null ? null : String(minor / 100)].filter((reading) => reading !== null));
      return readings.size === 1 && readings.has(value);
    });

  function date(answer: AiField): ExtractedField {
    // models often list the words as year, month, day; which words they are matters, not the order
    const field = { ...answer, wordIds: answer.wordIds.toSorted((a, b) => a - b) };
    const result = check(field, (raw) => (isIsoDate(raw.trim()) ? raw.trim() : undefined), (value, source) => parseDates(source).includes(value));
    const words = printed(field.wordIds);
    const readings = words === null ? [] : parseDates(read(words));
    // two possible readings: the person decides, so the model's choice is not stored as the value
    if (field.value === null || readings.length < 2) return result;
    return { raw: cleanText(field.value), value: null, wordIds: field.wordIds, grounded: true, candidates: readings };
  }

  function currency(): ExtractedField {
    const { value, wordIds } = ai.currency;
    if (value === null) return NOT_PRINTED;
    // the mark is often printed next to every amount, so each cited place must show it
    const places: number[][] = [];
    for (const id of wordIds) {
      const place = places.at(-1);
      if (place && place.at(-1) === id - 1) place.push(id);
      else places.push([id]);
    }
    const marks = places.map((place) => printed(place));
    const grounded = marks.length > 0 && marks.every((words) => words !== null && hasCurrencyMark(read(words), value));
    return { raw: value, value, wordIds: grounded ? wordIds : [], grounded, candidates: [] };
  }

  return {
    documentType,
    fields: {
      vendor: text(ai.vendor, MAX_LENGTH.vendor),
      documentNumber: text(ai.documentNumber, MAX_LENGTH.documentNumber),
      issueDate: date(ai.issueDate),
      dueDate: date(ai.dueDate),
      currency: currency(),
      subtotal: headerMoney(ai.subtotal),
      discount: headerMoney(ai.discount, true),
      tax: headerMoney(ai.tax),
      serviceCharge: headerMoney(ai.serviceCharge),
      total: headerMoney(ai.total),
      taxIncluded: { ...NOT_PRINTED, value: ai.taxIncluded ?? false },
    },
    lineItems: ai.lineItems.map(
      (line): Record<LineFieldKey, ExtractedField> => ({
        description: text(line.description, MAX_LENGTH.description),
        quantity: quantity(line.quantity),
        unitPrice: lineMoney(line.unitPrice),
        lineTotal: lineMoney(line.lineTotal),
      }),
    ),
  };
}
