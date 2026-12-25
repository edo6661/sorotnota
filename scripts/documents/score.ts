import type { AccuracyReport, Capture, DocumentTruth, Failure, FieldValue, MeasuredField, Tally } from "@/shared/accuracy";
import { HEADER_FIELD_KEYS, LINE_FIELD_KEYS, type ExtractedField, type ExtractionResult, type LineFieldKey } from "@/shared/extraction";
import { validate, type HeaderValues, type LineValues } from "@/shared/validation";

export type Check = { field: MeasuredField; expected: FieldValue; got: FieldValue; flagged: boolean };
export type ScoredDocument = { key: string; capture: Capture; synthetic: boolean; checks: Check[]; reason?: string; durationMs: number; inputTokens: number; outputTokens: number };

const valueOf = (field: ExtractedField | undefined): FieldValue => field?.value ?? null;
const sourcesOf = (fields: Partial<Record<string, ExtractedField>>) => Object.fromEntries(Object.entries(fields).map(([key, field]) => [key, { origin: "AI" as const, ...field! }]));

// the warnings a reviewer would see; a warning about a sum or a line points at every value in it
function warnings(result: ExtractionResult): (field: MeasuredField, line?: number) => boolean {
  const lines = result.lineItems.map((line, index) => ({ ...(Object.fromEntries(LINE_FIELD_KEYS.map((key) => [key, valueOf(line[key])])) as Omit<LineValues, "id">), id: String(index), sources: sourcesOf(line) }));
  const values = Object.fromEntries(HEADER_FIELD_KEYS.map((key) => [key, valueOf(result.fields[key])]));
  const flags = validate({ fields: { ...values, taxIncluded: values.taxIncluded === true } as HeaderValues, sources: sourcesOf(result.fields), lineItems: lines, possibleDuplicate: false });
  const codes = new Set(flags.map((flag) => flag.code));
  const paths = new Set(flags.map((flag) => flag.path));
  return (field, line) => {
    if (line !== undefined) return paths.has(field.replace("lineItems.", `lineItems.${line}.`)) || (codes.has("LINES_MISMATCH") && field === "lineItems.lineTotal");
    if (codes.has("TOTAL_MISMATCH") && ["subtotal", "discount", "tax", "serviceCharge", "total", "taxIncluded"].includes(field)) return true;
    return paths.has(field) || (codes.has("LINES_MISMATCH") && field === "subtotal");
  };
}

// lines are matched by their equal values, best match first, so one missing line does not shift the rest
function pairLines(expected: DocumentTruth["lineItems"], result: ExtractionResult["lineItems"]): (number | null)[] {
  const candidates = expected.flatMap((line, position) =>
    result.map((found, index) => ({ position, index, equal: LINE_FIELD_KEYS.filter((key) => valueOf(found[key]) === line[key]).length })),
  );
  candidates.sort((a, b) => b.equal - a.equal || Math.abs(a.position - a.index) - Math.abs(b.position - b.index));
  const pairs = expected.map((): number | null => null);
  const used = new Set<number>();
  for (const { position, index, equal } of candidates) {
    if (equal === 0 || pairs[position] !== null || used.has(index)) continue;
    pairs[position] = index;
    used.add(index);
  }
  return pairs;
}

export function checkDocument(truth: DocumentTruth, result: ExtractionResult | null): Check[] {
  const isFlagged = result ? warnings(result) : () => true;
  const checks: Check[] = [{ field: "documentType", expected: truth.documentType, got: result?.documentType ?? null, flagged: !result }];
  for (const field of HEADER_FIELD_KEYS) checks.push({ field, expected: truth[field], got: valueOf(result?.fields[field]), flagged: isFlagged(field) });
  const lines = result?.lineItems ?? [];
  const pairs = pairLines(truth.lineItems, lines);
  const add = (key: LineFieldKey, expected: FieldValue, index: number | null) => {
    const field = `lineItems.${key}` as const;
    checks.push({ field, expected, got: index === null ? null : valueOf(lines[index]?.[key]), flagged: index === null ? isFlagged("subtotal") : isFlagged(field, index) });
  };
  truth.lineItems.forEach((line, position) => LINE_FIELD_KEYS.forEach((key) => add(key, line[key], pairs[position] ?? null)));
  for (const index of lines.keys()) if (!pairs.includes(index)) for (const key of LINE_FIELD_KEYS) add(key, null, index);
  return checks;
}

const isWrong = (check: Check) => check.expected !== check.got;

function tally(checks: Check[]): Tally {
  const printed = checks.filter((check) => check.expected !== null);
  return { correct: printed.filter((check) => !isWrong(check)).length, printed: printed.length, extra: checks.filter((check) => check.expected === null && check.got !== null).length };
}

export function summarize(scored: ScoredDocument[], run: { model: string; promptVersion: string; date: string; price: { input: number; output: number } }): AccuracyReport {
  const digital = scored.filter((document) => document.capture === "digital");
  const image = scored.filter((document) => document.capture !== "digital");
  const of = (documents: ScoredDocument[], field: MeasuredField) => tally(documents.flatMap((document) => document.checks.filter((check) => check.field === field)));
  const untouched = (documents: ScoredDocument[]) => documents.filter((document) => !document.checks.some(isWrong)).length;
  const names: MeasuredField[] = ["documentType", ...HEADER_FIELD_KEYS, ...LINE_FIELD_KEYS.map((key) => `lineItems.${key}` as const)];
  const failures = scored.flatMap(({ key, checks, reason }): Failure[] => (reason ? [{ key, field: null, expected: null, got: null, flagged: true, reason }] : checks.filter(isWrong).map((check) => ({ key, ...check }))));
  const times = scored.map((document) => document.durationMs).sort((a, b) => a - b);
  const average = (pick: (document: ScoredDocument) => number) => scored.reduce((sum, document) => sum + pick(document), 0) / scored.length;
  const inputTokens = average((document) => document.inputTokens);
  const outputTokens = average((document) => document.outputTokens);
  const wrong = scored.flatMap((document) => document.checks.filter(isWrong));
  return {
    model: run.model,
    promptVersion: run.promptVersion,
    date: run.date,
    documents: { total: scored.length, synthetic: scored.filter((document) => document.synthetic).length, digital: digital.length, image: image.length },
    fields: names.map((field) => ({ field, digital: of(digital, field), image: of(image, field) })),
    untouched: { digital: untouched(digital), image: untouched(image) },
    wrongValues: { total: wrong.length, flagged: wrong.filter((check) => check.flagged).length },
    perDocument: {
      medianMs: Math.round(times[Math.floor(times.length / 2)] ?? 0),
      slowestMs: Math.round(times.at(-1) ?? 0),
      costUsd: Number(((inputTokens * run.price.input + outputTokens * run.price.output) / 1_000_000).toFixed(6)),
      inputTokens: Math.round(inputTokens),
      outputTokens: Math.round(outputTokens),
    },
    failures,
  };
}
