import { useTranslations } from "next-intl";
import type { DocumentDetail } from "@/shared/documents";
import { parsePath } from "./active-source";

// "Total" or "Quantity, line 2"
export function useFieldLabel(document: Pick<DocumentDetail, "lineItems">): (path: string) => string {
  const t = useTranslations("field");
  return (path) => {
    const target = parsePath(path);
    if (!target) return t("lineItems");
    if (target.kind === "header") return t(target.key);
    return t("inLine", { field: t(target.key), line: document.lineItems.findIndex((line) => line.id === target.lineId) + 1 });
  };
}
