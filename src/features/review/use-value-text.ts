import { useLocale, useTranslations } from "next-intl";
import { formatDate } from "@/lib/format";
import type { Value } from "@/shared/correct";
import { formatMoney } from "@/shared/money";
import type { Currency } from "@/shared/vocabulary";
import { kindOf } from "./fields";

// a value as people read it, for messages and history
export function useValueText(currency: Currency | null): (path: string, value: Value) => string {
  const t = useTranslations("field");
  const locale = useLocale();
  return (path, value) => {
    if (value === null || value === "") return t("empty");
    if (typeof value === "boolean") return t(value ? "yes" : "no");
    if (typeof value === "number") return formatMoney(value, currency);
    return kindOf(path) === "date" ? formatDate(value, locale) : value;
  };
}
