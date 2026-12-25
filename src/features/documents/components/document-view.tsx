"use client";

import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button, buttonClass } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { toApiError } from "@/lib/api-client";
import { useDocument } from "../api/documents";
import { useErrorText } from "./error-text";
import { FailureNotice } from "./failure-notice";
import { StatusLabel } from "./status-label";

export function DocumentView({ id }: { id: string }) {
  const t = useTranslations("document");
  const errorText = useErrorText();
  const { data: document, error, refetch, isRefetching } = useDocument(id);

  if (error && toApiError(error).code === "NOT_FOUND") {
    return (
      <div className="px-4 py-10">
        <h1 className="type-headline">{t("notFound")}</h1>
        <p className="type-prose mt-2">{errorText(toApiError(error))}</p>
        <Link href="/inbox" className={buttonClass("secondary", "mt-6")}>
          {t("backToInbox")}
        </Link>
      </div>
    );
  }
  return (
    <div className="flex flex-1 flex-col">
      <div className="flex min-h-11 flex-wrap items-center gap-x-4 gap-y-1 border-b bg-panel px-4 py-1.5">
        <Link href="/inbox" className="inline-flex items-center gap-1 text-muted hover:text-ink">
          <ChevronLeft aria-hidden size={16} strokeWidth={1.75} />
          {t("inbox")}
        </Link>
        {document ? (
          <>
            <h1 className="type-title min-w-0 truncate">{document.originalFilename}</h1>
            <StatusLabel status={document.status} />
            {document.source === "SAMPLE" ? <span className="type-label text-muted">{t("sample")}</span> : null}
          </>
        ) : (
          <Skeleton className="h-4 w-48" />
        )}
      </div>
      {error ? (
        <div role="alert" className="flex flex-wrap items-center gap-4 bg-stop-tint px-4 py-3">
          <p>{errorText(toApiError(error))}</p>
          <Button pending={isRefetching} onClick={() => void refetch()}>
            {t("tryAgain")}
          </Button>
        </div>
      ) : null}
      {document?.status === "QUEUED" || document?.status === "PROCESSING" ? (
        <p role="status" className="px-4 py-4">
          {t("reading")}
        </p>
      ) : null}
      {document?.status === "FAILED" ? <FailureNotice document={document} /> : null}
    </div>
  );
}
