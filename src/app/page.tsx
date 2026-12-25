import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { buttonClass } from "@/components/ui/button";

export default async function HomePage() {
  const t = await getTranslations("landing");
  return (
    <div className="mx-auto w-full max-w-[1120px] px-4 py-10 sm:py-18">
      <h1 className="type-display max-w-[16ch]">{t("headline")}</h1>
      <p className="type-prose mt-4">{t("intro")}</p>
      <Link href="/inbox" className={buttonClass("primary", "mt-6")}>
        {t("openInbox")}
      </Link>
    </div>
  );
}
