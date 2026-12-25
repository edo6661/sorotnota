import type { DocumentDetail } from "@/shared/documents";
import { HEADER_FIELD_KEYS, LINE_FIELD_KEYS, type FieldSource, type HeaderFieldKey, type LineFieldKey } from "@/shared/extraction";

export type FieldPath = { kind: "header"; key: HeaderFieldKey } | { kind: "line"; lineId: string; key: LineFieldKey };

// paths look like "total" or "lineItems.<id>.quantity", the same as in flags
export function parsePath(path: string): FieldPath | null {
  const header = HEADER_FIELD_KEYS.find((key) => key === path);
  if (header) return { kind: "header", key: header };
  const [list, lineId, name] = path.split(".");
  const key = LINE_FIELD_KEYS.find((candidate) => candidate === name);
  return list === "lineItems" && lineId && key ? { kind: "line", lineId, key } : null;
}

export function sourceAt(document: Pick<DocumentDetail, "sources" | "lineItems">, path: string): FieldSource | undefined {
  const field = parsePath(path);
  if (!field) return undefined;
  if (field.kind === "header") return document.sources[field.key];
  return document.lineItems.find((line) => line.id === field.lineId)?.sources[field.key];
}
