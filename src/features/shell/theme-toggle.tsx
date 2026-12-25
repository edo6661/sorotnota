"use client";

import { Moon, Sun } from "lucide-react";
import { useTranslations } from "next-intl";
import { THEME_COOKIE, type Theme } from "@/i18n/config";
import { savePreference } from "./preferences";

export function ThemeToggle() {
  const t = useTranslations("shell");
  return (
    <button
      type="button"
      aria-label={t("switchTheme")}
      title={t("switchTheme")}
      onClick={() => {
        const root = document.documentElement;
        const system: Theme = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
        const next: Theme = (root.dataset.theme ?? system) === "dark" ? "light" : "dark";
        root.dataset.theme = next;
        savePreference(THEME_COOKIE, next);
      }}
      className="inline-flex size-8 items-center justify-center rounded-control text-muted hover:text-ink pointer-coarse:size-11"
    >
      <Moon aria-hidden size={16} strokeWidth={1.75} className="dark:hidden" />
      <Sun aria-hidden size={16} strokeWidth={1.75} className="hidden dark:block" />
    </button>
  );
}
