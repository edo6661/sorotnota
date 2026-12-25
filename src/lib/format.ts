import type { Locale } from "@/i18n/config";
import { TIME_ZONE } from "@/shared/time";

const LANGUAGE: Record<Locale, string> = { en: "en-GB", id: "id-ID" };

// a business date has no time zone, so it is formatted in UTC exactly as stored
export function formatDate(date: string, locale: Locale): string {
  return new Intl.DateTimeFormat(LANGUAGE[locale], { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
}

export function formatTime(instant: string, locale: Locale): string {
  return new Intl.DateTimeFormat(LANGUAGE[locale], { hour: "2-digit", minute: "2-digit", timeZone: TIME_ZONE }).format(new Date(instant));
}

export function formatBytes(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
