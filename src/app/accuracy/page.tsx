import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AccuracyReportView } from "@/features/accuracy/accuracy-report";
import { OpenSampleButton } from "@/features/samples/open-sample-button";
import { accuracyReport } from "@/features/accuracy/report";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("accuracy"))("title"), alternates: { canonical: "/accuracy" } };
}

export default async function AccuracyPage() {
  const t = await getTranslations("accuracy");
  return (
    <div className="flex-1 bg-panel">
      <div className="mx-auto w-full max-w-[1120px] px-4 py-10 sm:py-18">
        <h1 className="type-headline">{t("title")}</h1>
        {accuracyReport ? (
          <AccuracyReportView report={accuracyReport} />
        ) : (
          <>
            <h2 className="type-title mt-6">{t("notMeasured")}</h2>
            <p className="type-prose mt-1">{t("notMeasuredDetail")}</p>
            <div className="mt-6 flex flex-wrap">
              <OpenSampleButton sampleKey="wrong-total-receipt" label={(await getTranslations("samples"))("try")} />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
