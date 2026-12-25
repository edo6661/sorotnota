export const LOCALES = ["en", "id"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";
export const LOCALE_COOKIE = "sn_locale";

export const THEMES = ["light", "dark"] as const;
export type Theme = (typeof THEMES)[number];
export const THEME_COOKIE = "sn_theme";

export const isLocale = (value: unknown): value is Locale => LOCALES.includes(value as Locale);
export const isTheme = (value: unknown): value is Theme => THEMES.includes(value as Theme);
