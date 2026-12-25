import type { Metadata } from "next";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { FailureTable } from "@/features/accuracy/failure-table";
import { FieldTable } from "@/features/accuracy/field-table";
import { accuracyReport } from "@/features/accuracy/report";
import { REPOSITORY_URL } from "@/features/landing/links";
import { Pipeline } from "@/features/landing/pipeline";
import { SampleGallery } from "@/features/landing/sample-gallery";
import { SourceDemo } from "@/features/landing/source-demo";
import { Story } from "@/features/landing/story";
import { OpenSampleButton } from "@/features/samples/open-sample-button";
import { UploadLink } from "@/features/shell/upload-link";
import { formatDate } from "@/lib/format";
import { formatMoney } from "@/shared/money";
import { gallery, readStory, STORY_KEY } from "./_landing/story-document";

function Section({ title, intro, children }: { title: string; intro: string; children?: ReactNode }) {
  return (
    <section className="mt-10 sm:mt-18">
      <h2 className="type-headline">{title}</h2>
      <p className="type-prose mt-2">{intro}</p>
      {children}
    </section>
  );
}

export const metadata: Metadata = { alternates: { canonical: "/" } };

export default async function HomePage() {
  const [t, locale] = await Promise.all([getTranslations(), getLocale()]);
  const story = readStory();
  const { values, corrected, marksOf } = story;
  const money = (minor: number | null) => formatMoney(minor ?? 0, values.currency);
  const warning = t("flag.TOTAL_MISMATCH", { sum: money(corrected.total), total: money(values.total), difference: money(Math.abs((corrected.total ?? 0) - (values.total ?? 0))) });
  return (
    <div className="mx-auto w-full max-w-[1120px] px-4 py-8 sm:py-14">
      <div className="grid items-center gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <div>
          <h1 className="type-display">{t("landing.headline")}</h1>
          <p className="type-prose mt-4">{t("landing.intro")}</p>
          <div className="mt-6 flex flex-wrap items-start gap-3">
            <OpenSampleButton sampleKey={STORY_KEY} label={t("samples.try")} variant="primary" />
            <UploadLink>{t("landing.uploadOwn")}</UploadLink>
          </div>
          <p className="mt-3 text-muted">{t("landing.noLogin")}</p>
        </div>
        <SourceDemo
          image={story.image}
          alt={t("landing.demoAlt")}
          aspect={story.aspect}
          fields={[
            { key: "vendor", label: t("field.vendor"), value: values.vendor ?? "", marks: marksOf("vendor") },
            { key: "issueDate", label: t("field.issueDate"), value: formatDate(values.issueDate ?? "", locale), marks: marksOf("issueDate") },
            { key: "tax", label: t("field.tax"), value: money(values.tax), marks: marksOf("tax") },
            { key: "total", label: t("field.total"), value: money(values.total), marks: marksOf("total"), warning },
          ]}
        />
      </div>

      <Section title={t("landing.story.title")} intro={t("landing.story.intro")}>
        <Story story={story} warning={warning} />
      </Section>

      <Section title={t("samples.title")} intro={t("samples.intro")}>
        <SampleGallery samples={gallery} />
      </Section>

      {accuracyReport ? (
        <Section title={t("landing.accuracy.title")} intro={t("landing.accuracy.intro", { total: accuracyReport.documents.total, synthetic: accuracyReport.documents.synthetic })}>
          <div className="mt-4 flex flex-col gap-4">
            <FieldTable report={accuracyReport} only={["vendor", "issueDate", "total", "lineItems.description"]} />
            {accuracyReport.failures[0] ? <FailureTable failures={accuracyReport.failures.slice(0, 1)} /> : null}
          </div>
          <Link href="/accuracy" className="mt-4 inline-block underline">
            {t("landing.accuracy.link")}
          </Link>
        </Section>
      ) : null}

      <Section title={t("landing.pipeline.title")} intro={t("landing.pipeline.intro")}>
        <Pipeline />
        {REPOSITORY_URL ? (
          <a href={REPOSITORY_URL} className="mt-6 inline-block underline">
            {t("landing.pipeline.code")}
          </a>
        ) : null}
      </Section>

      <Section title={t("landing.privacy.title")} intro={t("landing.privacy.data")}>
        <p className="type-prose mt-3">{t("landing.privacy.limits")}</p>
      </Section>

      <footer className="mt-10 border-t pt-4 text-muted sm:mt-18">
        <p>{t("landing.footer")}</p>
      </footer>
    </div>
  );
}
