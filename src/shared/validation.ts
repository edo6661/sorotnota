import type { FieldSource, HeaderFieldKey, LineFieldKey } from "./extraction";
import type { Currency } from "./vocabulary";

export const FLAG_CODES = ["MISSING_REQUIRED", "TOTAL_MISMATCH", "LINES_MISMATCH", "UNGROUNDED", "AMBIGUOUS_DATE", "POSSIBLE_DUPLICATE"] as const;
export type FlagCode = (typeof FLAG_CODES)[number];
export type FlagLevel = "BLOCKING" | "WARNING";
export type Flag = { code: FlagCode; level: FlagLevel; path: string | null };

export type HeaderValues = {
  vendor: string | null;
  documentNumber: string | null;
  issueDate: string | null;
  dueDate: string | null;
  currency: Currency | null;
  subtotal: number | null;
  discount: number | null;
  tax: number | null;
  serviceCharge: number | null;
  total: number | null;
  taxIncluded: boolean;
};

export type LineValues = { id: string; description: string | null; quantity: string | null; unitPrice: number | null; lineTotal: number | null };

type Sources<K extends string> = Partial<Record<K, FieldSource>>;

export type ValidationInput = {
  fields: HeaderValues;
  sources: Sources<HeaderFieldKey>;
  lineItems: (LineValues & { sources: Sources<LineFieldKey> })[];
  // only the server can see other documents
  possibleDuplicate: boolean;
};

const REQUIRED = ["vendor", "issueDate", "currency", "total"] as const;

export function expectedTotal(fields: HeaderValues): number | null {
  if (fields.subtotal === null) return null;
  return fields.subtotal - (fields.discount ?? 0) + (fields.taxIncluded ? 0 : (fields.tax ?? 0)) + (fields.serviceCharge ?? 0);
}

export function sumOfLines(lines: Pick<LineValues, "lineTotal">[]): number | null {
  if (lines.length === 0) return null;
  let sum = 0;
  for (const line of lines) {
    if (line.lineTotal === null) return null;
    sum += line.lineTotal;
  }
  return sum;
}

export function validate({ fields, sources, lineItems, possibleDuplicate }: ValidationInput): Flag[] {
  const flags: Flag[] = [];
  const warn = (code: FlagCode, path: string | null) => flags.push({ code, level: "WARNING", path });

  for (const key of REQUIRED) if (fields[key] === null) flags.push({ code: "MISSING_REQUIRED", level: "BLOCKING", path: key });

  const expected = expectedTotal(fields);
  if (expected !== null && fields.total !== null && expected !== fields.total) warn("TOTAL_MISMATCH", "total");

  const lines = sumOfLines(lineItems);
  if (lines !== null && fields.subtotal !== null && lines !== fields.subtotal) warn("LINES_MISMATCH", "subtotal");

  const checkSource = (source: FieldSource | undefined, path: string) => {
    if (source?.origin !== "AI") return;
    if (source.grounded === false) warn("UNGROUNDED", path);
    if (source.candidates.length === 2) warn("AMBIGUOUS_DATE", path);
  };
  for (const [key, source] of Object.entries(sources)) checkSource(source, key);
  for (const line of lineItems) for (const [key, source] of Object.entries(line.sources)) checkSource(source, `lineItems.${line.id}.${key}`);

  if (possibleDuplicate) warn("POSSIBLE_DUPLICATE", null);
  return flags;
}
