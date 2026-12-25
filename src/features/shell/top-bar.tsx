import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { LocaleSwitch } from "./locale-switch";
import { NavLink } from "./nav-link";
import { ThemeToggle } from "./theme-toggle";
import { UploadLink } from "./upload-link";

export async function TopBar() {
  const t = await getTranslations();
  return (
    <header className="flex h-12 shrink-0 items-stretch gap-2 border-b bg-panel px-3 whitespace-nowrap sm:gap-6 sm:px-4 max-sm:h-13">
      <Link href="/" className="type-title flex items-center">
        {t("app.name")}
      </Link>
      <nav aria-label={t("shell.mainNavigation")} className="flex items-stretch sm:gap-1">
        <NavLink href="/inbox">{t("shell.inbox")}</NavLink>
        <NavLink href="/accuracy">{t("shell.accuracy")}</NavLink>
      </nav>
      <div className="ml-auto flex items-center sm:gap-1">
        <LocaleSwitch />
        <ThemeToggle />
        <UploadLink className="ml-1 max-sm:hidden" />
      </div>
    </header>
  );
}
