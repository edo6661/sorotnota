import { OctagonX, TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import type { DocumentListItem } from "@/shared/documents";

export function FlagCounts({ counts }: { counts: DocumentListItem["flagCounts"] }) {
  const t = useTranslations("inbox");
  if (counts.blocking + counts.warning === 0) return null;
  return (
    <span className="inline-flex items-center gap-3 whitespace-nowrap">
      {counts.blocking > 0 ? (
        <span className="inline-flex items-center gap-1 text-stop">
          <OctagonX aria-hidden size={16} strokeWidth={1.75} />
          {t("requiredCount", { count: counts.blocking })}
        </span>
      ) : null}
      {counts.warning > 0 ? (
        <span className="inline-flex items-center gap-1 text-warn">
          <TriangleAlert aria-hidden size={16} strokeWidth={1.75} />
          {t("checkCount", { count: counts.warning })}
        </span>
      ) : null}
    </span>
  );
}
