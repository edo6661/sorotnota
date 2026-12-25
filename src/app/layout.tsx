import type { Metadata, Viewport } from "next";
import { Archivo } from "next/font/google";
import { cookies } from "next/headers";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { Providers } from "@/features/shell/providers";
import { TopBar } from "@/features/shell/top-bar";
import { isTheme, THEME_COOKIE } from "@/i18n/config";
import { getEnv } from "@/server/config/env";
import "./globals.css";

const archivo = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--font-archivo", display: "swap" });

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app");
  return {
    metadataBase: new URL(getEnv().APP_ORIGIN),
    title: { default: t("name"), template: `%s · ${t("name")}` },
    description: t("description"),
    openGraph: { type: "website", siteName: t("name"), title: t("name"), description: t("description"), images: [{ url: "/og.png", width: 1200, height: 630 }] },
    twitter: { card: "summary_large_image" },
  };
}

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const [locale, t, store] = await Promise.all([getLocale(), getTranslations("shell"), cookies()]);
  const theme = store.get(THEME_COOKIE)?.value;
  return (
    // the server renders both choices from cookies, so nothing flashes on reload
    <html lang={locale} data-theme={isTheme(theme) ? theme : undefined} className={archivo.variable}>
      <body className="flex flex-col">
        <a href="#main" className="sr-only z-50 rounded-control bg-panel focus:not-sr-only focus:px-3 focus:py-2 focus:fixed focus:top-2 focus:left-2">
          {t("skipToContent")}
        </a>
        <NextIntlClientProvider>
          <Providers>
            <TopBar />
            <main id="main" tabIndex={-1} className="flex min-h-0 flex-1 flex-col outline-none">
              {children}
            </main>
          </Providers>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
