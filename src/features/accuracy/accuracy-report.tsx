import { useLocale, useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { formatDate } from "@/lib/format";
import type { AccuracyReport } from "@/shared/accuracy";
import { FailureTable } from "./failure-table";
import { FieldTable } from "./field-table";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-10 sm:mt-18">
      <h2 className="type-headline">{title}</h2>
      {children}
    </section>
  );
}

export function AccuracyReportView({ report }: { report: AccuracyReport }) {
  const t = useTranslations("accuracy");
  const locale = useLocale();
  const { documents, untouched, wrongValues, perDocument, failures } = report;
  return (
    <>
      <p className="type-prose mt-3">
        {t("measured", { total: documents.total, synthetic: documents.synthetic, model: report.model, prompt: report.promptVersion, date: formatDate(report.date, locale) })}
      </p>
      {documents.synthetic === documents.total ? <p className="type-prose mt-3">{t("syntheticOnly")}</p> : null}

      <Section title={t("fieldsTitle")}>
        <p className="type-prose mt-2 mb-4">{t("fieldsDetail")}</p>
        <FieldTable report={report} />
      </Section>

      <Section title={t("effortTitle")}>
        <p className="type-prose mt-2">{t("untouched", { digital: untouched.digital, digitalTotal: documents.digital, image: untouched.image, imageTotal: documents.image })}</p>
        <p className="type-prose mt-3">{t("wrongValues", { total: wrongValues.total, flagged: wrongValues.flagged })}</p>
      </Section>

      <Section title={t("costTitle")}>
        <p className="type-prose mt-2">
          {t("cost", { median: perDocument.medianMs / 1_000, slowest: perDocument.slowestMs / 1_000, cost: perDocument.costUsd * 1_000, input: perDocument.inputTokens, output: perDocument.outputTokens })}
        </p>
      </Section>

      <Section title={t("failuresTitle")}>
        <p className="type-prose mt-2 mb-4">{t(failures.length === 0 ? "noFailures" : "failuresDetail", { count: failures.length })}</p>
        {failures.length > 0 ? <FailureTable failures={failures} /> : null}
      </Section>
    </>
  );
}
