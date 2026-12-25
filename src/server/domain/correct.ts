import type { Correction, LineEdit } from "@/shared/corrections";
import type { LineItem } from "@/shared/documents";
import { HEADER_FIELD_KEYS, LINE_FIELD_KEYS, type FieldSource, type HeaderFieldKey, type LineFieldKey } from "@/shared/extraction";
import type { HeaderValues } from "@/shared/validation";

type Value = string | number | boolean | null;
type Edit = { value: Value; wordIds?: number[] | undefined };
type LineSummary = Record<LineFieldKey, Value>;
export type Change = { path: string; from: Value | LineSummary | string[]; to: Value | LineSummary | string[] };

export type Current = { fields: HeaderValues; sources: Partial<Record<HeaderFieldKey, FieldSource>>; lineItems: LineItem[] };
export type Corrected = Current & { linesChanged: boolean; changes: Change[] };

const EMPTY_LINE = { extractionIndex: null, description: null, quantity: null, unitPrice: null, lineTotal: null };
const byUser = (wordIds: number[] = []): FieldSource => ({ origin: "USER", wordIds, grounded: null, candidates: [] });
const summary = ({ description, quantity, unitPrice, lineTotal }: LineItem): LineSummary => ({ description, quantity, unitPrice, lineTotal });
const sameWords = (a: number[], b: number[]) => a.length === b.length && a.every((id) => b.includes(id));
const sameList = <T>(a: T[], b: T[]) => a.length === b.length && a.every((item, index) => item === b[index]);

// null when the edit changes nothing; pointing the same value at other words is a change
function editedSource(value: Value, source: FieldSource | undefined, edit: Edit): FieldSource | null {
  if (edit.value !== value) return byUser(edit.value === null ? [] : edit.wordIds);
  if (value === null || edit.wordIds === undefined || sameWords(edit.wordIds, source?.wordIds ?? [])) return null;
  return byUser(edit.wordIds);
}

function correctLine(id: string, old: LineItem | undefined, edit: LineEdit, changes: Change[]): LineItem {
  // every value of an added line comes from the person, also the empty ones
  const line: LineItem = old ? { ...old, sources: { ...old.sources } } : { id, ...EMPTY_LINE, sources: Object.fromEntries(LINE_FIELD_KEYS.map((key) => [key, byUser()])) };
  for (const key of LINE_FIELD_KEYS) {
    const next = edit[key];
    const source = next && editedSource(line[key], line.sources[key], next);
    if (!next || !source) continue;
    if (old) changes.push({ path: `lineItems.${id}.${key}`, from: line[key], to: next.value });
    Object.assign(line, { [key]: next.value });
    line.sources[key] = source;
  }
  if (!old) changes.push({ path: `lineItems.${id}`, from: null, to: summary(line) });
  return line;
}

export function correct(current: Current, correction: Correction): Corrected {
  const changes: Change[] = [];
  const fields = { ...current.fields };
  const sources = { ...current.sources };
  for (const key of HEADER_FIELD_KEYS) {
    const next = correction.fields?.[key];
    const source = next && editedSource(fields[key], sources[key], next);
    if (!next || !source) continue;
    changes.push({ path: key, from: fields[key], to: next.value });
    Object.assign(fields, { [key]: next.value });
    sources[key] = source;
  }
  if (!correction.lineItems) return { fields, sources, lineItems: current.lineItems, linesChanged: false, changes };

  const headerChanges = changes.length;
  const old = new Map(current.lineItems.map((line) => [line.id, line]));
  const lineItems = correction.lineItems.map((edit) => correctLine(edit.id, old.get(edit.id), edit, changes));
  const kept = new Set(lineItems.map((line) => line.id));
  for (const line of current.lineItems) if (!kept.has(line.id)) changes.push({ path: `lineItems.${line.id}`, from: summary(line), to: null });
  const before = current.lineItems.filter((line) => kept.has(line.id)).map((line) => line.id);
  const after = lineItems.filter((line) => old.has(line.id)).map((line) => line.id);
  if (!sameList(before, after)) changes.push({ path: "lineItems", from: before, to: after });
  return { fields, sources, lineItems, linesChanged: changes.length > headerChanges, changes };
}
