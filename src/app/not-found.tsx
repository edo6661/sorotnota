import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { buttonClass } from "@/components/ui/button";

export default async function NotFound() {
  const t = await getTranslations("notFound");
  return (
    <div className="mx-auto w-full max-w-[1120px] px-4 py-10">
      <h1 className="type-headline">{t("title")}</h1>
      <p className="type-prose mt-2">{t("detail")}</p>
      <Link href="/inbox" className={buttonClass("secondary", "mt-6")}>
        {t("backToInbox")}
      </Link>
    </div>
  );
}
