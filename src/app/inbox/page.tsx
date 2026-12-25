import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("inbox"))("title") };
}

export default async function InboxPage() {
  const t = await getTranslations("inbox");
  return (
    <div className="px-4 py-4">
      <h1 className="type-headline">{t("title")}</h1>
      <p className="mt-2 text-muted">{t("empty")}</p>
    </div>
  );
}
