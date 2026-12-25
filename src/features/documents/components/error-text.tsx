import { useLocale, useTranslations } from "next-intl";
import type { ApiError } from "@/lib/api-client";
import { formatTime } from "@/lib/format";

const SCOPES = ["WORKSPACE", "IP", "TOTAL"] as const;

// one place that turns an API error into words
export function useErrorText(): (error: ApiError) => string {
  const t = useTranslations("errors");
  const locale = useLocale();
  return (error) => {
    const { scope, resetsAt, retryAfterSeconds } = error.details;
    if (error.code === "QUOTA_EXCEEDED" && typeof resetsAt === "string") {
      const known = SCOPES.find((value) => value === scope) ?? "TOTAL";
      return t(`quotaScope.${known}`, { time: formatTime(resetsAt, locale) });
    }
    if (error.code === "RATE_LIMITED" && typeof retryAfterSeconds === "number") return t("rateLimitedFor", { seconds: retryAfterSeconds });
    return t(error.code);
  };
}
