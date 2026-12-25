import { Minus, Pencil, ScanSearch, ScanText } from "lucide-react";
import { useTranslations } from "next-intl";
import type { FieldSource } from "@/shared/extraction";

export type SourceState = "found" | "notFound" | "notPrinted" | "edited" | "inferred";
const ICONS = { found: ScanText, notFound: ScanSearch, notPrinted: Minus, edited: Pencil, inferred: Minus };

export function sourceState(source: FieldSource | undefined, inferred = false): SourceState {
  if (source?.origin === "USER") return "edited";
  if (inferred) return "inferred";
  return source?.grounded === true ? "found" : source?.grounded === false ? "notFound" : "notPrinted";
}

export function SourceNote({ state }: { state: SourceState }) {
  const t = useTranslations("source");
  const Icon = ICONS[state];
  return (
    <span className="type-label inline-flex items-center gap-1 whitespace-nowrap text-muted">
      <Icon aria-hidden size={14} strokeWidth={1.75} />
      {t(state)}
    </span>
  );
}
