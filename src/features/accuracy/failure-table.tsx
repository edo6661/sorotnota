import { useLocale, useTranslations } from "next-intl";
import { formatDate } from "@/lib/format";
import type { Failure, FieldValue } from "@/shared/accuracy";
import type { FailureReason } from "@/shared/vocabulary";
import { toPlainDecimal } from "@/shared/money";
import { useMeasuredLabel } from "./field-table";

const HEAD = "type-label px-3 py-2 text-left font-[520] text-muted";
const CELL = "px-3 py-2 align-top";

function useFailureValue(): (failure: Failure, value: FieldValue) => string {
  const t = useTranslations();
  const locale = useLocale();
  return ({ field }, value) => {
    if (value === null) return t("accuracy.nothing");
    if (typeof value === "boolean") return t(value ? "field.yes" : "field.no");
    // the currency can itself be the mistake, so amounts stay plain
    if (typeof value === "number") return toPlainDecimal(value);
    return field === "issueDate" || field === "dueDate" ? formatDate(value, locale) : value;
  };
}

export function FailureTable({ failures }: { failures: Failure[] }) {
  const t = useTranslations();
  const labelOf = useMeasuredLabel();
  const valueOf = useFailureValue();
  return (
    <div className="overflow-x-auto" role="region" aria-label={t("accuracy.failuresTitle")} tabIndex={0}>
      <table className="w-full min-w-[44rem] border-collapse bg-panel">
        <thead>
          <tr className="border-y">
            {(["document", "field", "expected", "got", "warned"] as const).map((column) => (
              <th key={column} scope="col" className={HEAD}>{t(`accuracy.${column}`)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {failures.map((failure, index) => (
            <tr key={index} className="border-b">
              <td className={`${CELL} whitespace-nowrap`}>{failure.key}</td>
              {failure.field === null ? (
                <td className={CELL} colSpan={3}>{t(`failure.reason.${failure.reason as FailureReason}`)}</td>
              ) : (
                <>
                  <td className={CELL}>{labelOf(failure.field)}</td>
                  <td className={`${CELL} type-value`}>{valueOf(failure, failure.expected)}</td>
                  <td className={`${CELL} type-value`}>{valueOf(failure, failure.got)}</td>
                </>
              )}
              <td className={CELL}>{t(failure.flagged ? "field.yes" : "field.no")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
