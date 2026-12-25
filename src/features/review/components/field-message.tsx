"use client";

import { OctagonX, TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import type { DocumentDetail } from "@/shared/documents";
import { formatMoney } from "@/shared/money";
import { expectedTotal, sumOfLines, type Flag } from "@/shared/validation";
import type { Problem } from "../fields";
import { messageId, useTyping } from "../review-context";
import { useFieldLabel } from "../use-field-label";

export function useFlagText(document: DocumentDetail): (flag: Flag) => string {
  const t = useTranslations("flag");
  const labelOf = useFieldLabel(document);
  return ({ code, path }) => {
    const { fields, lineItems, duplicateOf } = document;
    const money = (value: number | null) => formatMoney(value ?? 0, fields.currency);
    if (code === "MISSING_REQUIRED") return t("MISSING_REQUIRED", { field: labelOf(path ?? "") });
    if (code === "TOTAL_MISMATCH") {
      const sum = expectedTotal(fields) ?? 0;
      return t("TOTAL_MISMATCH", { sum: money(sum), total: money(fields.total), difference: money(Math.abs(sum - (fields.total ?? 0))) });
    }
    if (code === "LINES_MISMATCH") return t("LINES_MISMATCH", { sum: money(sumOfLines(lineItems)), subtotal: money(fields.subtotal) });
    if (code === "POSSIBLE_DUPLICATE") return t("POSSIBLE_DUPLICATE", { document: duplicateOf?.originalFilename ?? "" });
    return t(code);
  };
}

export function LevelIcon({ level }: { level: Flag["level"] }) {
  const Icon = level === "BLOCKING" ? OctagonX : TriangleAlert;
  return <Icon aria-hidden size={14} strokeWidth={1.75} className="mt-0.5 shrink-0" />;
}

// the reason is always visible, next to the value it is about
export function FieldMessage({ path, flags, textOf }: { path: string; flags: Flag[]; textOf: (flag: Flag) => string }) {
  const t = useTranslations("flag");
  const typing = useTyping(path);
  if (!typing?.problem && flags.length === 0) return null;
  return (
    <div id={messageId(path)} className="type-label mt-1 flex flex-col gap-1">
      {typing?.problem ? <ProblemText problem={typing.problem} text={typing.text} /> : null}
      {flags.map((flag) => (
        <p key={flag.code} className={flag.level === "BLOCKING" ? "flex gap-1.5 text-stop" : "flex gap-1.5 text-warn"}>
          <LevelIcon level={flag.level} />
          <span>
            <span className="font-[620]">{t(`level.${flag.level}`)}</span> {textOf(flag)}
          </span>
        </p>
      ))}
    </div>
  );
}

export function ProblemText({ problem, text }: { problem: Problem; text: string }) {
  const t = useTranslations("problem");
  return (
    <p role="alert" className="flex gap-1.5 text-stop">
      <LevelIcon level="BLOCKING" />
      {t(problem, { text: text.length > 40 ? `${text.slice(0, 40)}…` : text })}
    </p>
  );
}
