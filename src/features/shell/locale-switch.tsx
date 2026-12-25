"use client";

import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useTransition } from "react";
import { LOCALE_COOKIE, LOCALES } from "@/i18n/config";
import { cn } from "@/lib/cn";
import { savePreference } from "./preferences";

export function LocaleSwitch() {
  const t = useTranslations("shell");
  const active = useLocale();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <div role="group" aria-label={t("language")} className="flex">
      {LOCALES.map((locale) => (
        <button
          key={locale}
          type="button"
          lang={locale}
          aria-pressed={locale === active}
          aria-label={t(`languageName.${locale}`)}
          aria-disabled={pending}
          onClick={() => {
            // stays focusable while switching, so the keyboard position is kept
            if (pending) return;
            savePreference(LOCALE_COOKIE, locale);
            startTransition(() => router.refresh());
          }}
          className={cn(
            "type-label h-8 rounded-control px-2 pointer-coarse:h-11 pointer-coarse:min-w-11",
            locale === active ? "text-ink underline decoration-2 max-sm:hidden" : "text-muted hover:text-ink",
          )}
        >
          {locale.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
