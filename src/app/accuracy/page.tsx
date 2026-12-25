import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("accuracy"))("title") };
}

export default async function AccuracyPage() {
  const t = await getTranslations("accuracy");
  return (
    <div className="mx-auto w-full max-w-[1120px] px-4 py-10">
      <h1 className="type-headline">{t("title")}</h1>
      <h2 className="type-title mt-6">{t("notMeasured")}</h2>
      <p className="type-prose mt-1">{t("notMeasuredDetail")}</p>
    </div>
  );
}
