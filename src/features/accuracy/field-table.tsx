import { useTranslations } from "next-intl";
import type { AccuracyReport, MeasuredField, Tally } from "@/shared/accuracy";
import type { LineFieldKey } from "@/shared/extraction";

const HEAD = "type-label px-3 py-2 max-sm:px-2 text-left font-[520] text-muted";

export function useMeasuredLabel(): (field: MeasuredField) => string {
  const t = useTranslations();
  return (field) => {
    if (field === "documentType") return t("accuracy.documentType");
    if (field.startsWith("lineItems.")) return t("accuracy.lineField", { field: t(`field.${field.slice(10) as LineFieldKey}`) });
    return t(`field.${field as Exclude<MeasuredField, "documentType" | `lineItems.${LineFieldKey}`>}`);
  };
}

function Score({ tally }: { tally: Tally }) {
  const t = useTranslations("accuracy");
  return (
    <td className="px-3 py-2 max-sm:px-2 text-right align-top">
      {tally.printed === 0 ? (
        <span className="text-muted">{t("notPrinted")}</span>
      ) : (
        <span className="type-value whitespace-nowrap">
          {t("percent", { value: tally.correct / tally.printed })} <span className="font-normal text-muted max-sm:block">{t("of", { correct: tally.correct, printed: tally.printed })}</span>
        </span>
      )}
      {tally.extra > 0 ? <span className="type-label block text-warn">{t("extra", { count: tally.extra })}</span> : null}
    </td>
  );
}

export function FieldTable({ report, only }: { report: AccuracyReport; only?: MeasuredField[] }) {
  const t = useTranslations("accuracy");
  const labelOf = useMeasuredLabel();
  const rows = only ? report.fields.filter((row) => only.includes(row.field)) : report.fields;
  return (
    <table className="w-full border-collapse bg-panel">
      <caption className="sr-only">{t("tableCaption")}</caption>
      <thead>
        <tr className="border-y">
          <th scope="col" className={HEAD}>{t("field")}</th>
          <th scope="col" className={`${HEAD} text-right`}>{t("digital", { count: report.documents.digital })}</th>
          <th scope="col" className={`${HEAD} text-right`}>{t("image", { count: report.documents.image })}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.field} className="border-b">
            <th scope="row" className="px-3 py-2 max-sm:px-2 text-left align-top font-normal">{labelOf(row.field)}</th>
            <Score tally={row.digital} />
            <Score tally={row.image} />
          </tr>
        ))}
      </tbody>
    </table>
  );
}
