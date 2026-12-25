"use client";

import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { StatusLabel } from "@/features/documents/components/status-label";
import type { DocumentDetail } from "@/shared/documents";

export const SPLIT = "min-h-0 flex-1 lg:grid lg:grid-rows-[minmax(0,1fr)] lg:grid-cols-[52fr_48fr] xl:grid-cols-[58fr_42fr]";
export const fileOf = (document: DocumentDetail) => ({ fileUrl: `/api/v1/documents/${document.id}/file`, mimeType: document.mimeType, pageCount: document.pageCount });

export function ReviewBar({ document, children }: { document?: DocumentDetail; children?: ReactNode }) {
  const t = useTranslations("document");
  return (
    <div className="flex min-h-11 flex-wrap items-center gap-x-4 gap-y-1 border-b bg-panel px-4 py-1.5">
      <Link href="/inbox" className="inline-flex items-center gap-1 text-muted hover:text-ink pointer-coarse:min-h-11">
        <ChevronLeft aria-hidden size={16} strokeWidth={1.75} />
        {t("inbox")}
      </Link>
      {document ? (
        <>
          <h1 className="type-title min-w-0 truncate">{document.originalFilename}</h1>
          <StatusLabel status={document.status} />
          {document.source === "SAMPLE" ? <span className="type-label text-muted">{t("sample")}</span> : null}
        </>
      ) : null}
      {children}
    </div>
  );
}
