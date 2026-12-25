"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

export default function ErrorPage({ retry }: { error: Error; retry: () => void }) {
  const t = useTranslations("errorPage");
  return (
    <div role="alert" className="mx-auto w-full max-w-[1120px] px-4 py-10">
      <h1 className="type-headline">{t("title")}</h1>
      <p className="type-prose mt-2">{t("detail")}</p>
      <Button className="mt-6" onClick={retry}>
        {t("retry")}
      </Button>
    </div>
  );
}
