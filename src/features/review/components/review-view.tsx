"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useDocument } from "@/features/documents/api/documents";
import { useErrorText } from "@/features/documents/components/error-text";
import { FailureNotice } from "@/features/documents/components/failure-notice";
import { toApiError } from "@/lib/api-client";
import { cn } from "@/lib/cn";
import type { DocumentDetail } from "@/shared/documents";
import type { DocumentStatus } from "@/shared/vocabulary";
import { DocumentViewer } from "../viewer/document-viewer";
import { Review } from "./review";
import { fileOf, ReviewBar, SPLIT } from "./review-bar";

const HAS_VALUES: ReadonlySet<DocumentStatus> = new Set(["NEEDS_REVIEW", "APPROVED", "REJECTED"]);

export function ReviewView({ id }: { id: string }) {
  const t = useTranslations("document");
  const errorText = useErrorText();
  const { data: document, error, refetch, isRefetching } = useDocument(id);

  const app = useTranslations("app");
  const filename = document?.originalFilename;
  // several open documents stay apart in the tab bar
  useEffect(() => {
    if (filename) window.document.title = `${filename} · ${app("name")}`;
  }, [app, filename]);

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
    // the panes scroll on their own, so the screen itself has a fixed height below the top bar
    <div className="flex h-[calc(100dvh-3rem)] max-sm:h-[calc(100dvh-3.25rem)] min-h-96 flex-col">
      {document && HAS_VALUES.has(document.status) ? null : <ReviewBar document={document}>{document || error ? null : <Skeleton className="h-4 w-48" />}</ReviewBar>}
      {error ? (
        <div role="alert" className="flex flex-wrap items-center gap-4 bg-stop-tint px-4 py-3">
          <p>{errorText(toApiError(error))}</p>
          <Button pending={isRefetching} onClick={() => void refetch()}>
            {t("tryAgain")}
          </Button>
        </div>
      ) : null}
      {!document ? null : HAS_VALUES.has(document.status) ? <Review key={document.id} document={document} /> : <Unread document={document} />}
    </div>
  );
}

// no values yet: the document stays visible next to what is happening
function Unread({ document }: { document: DocumentDetail }) {
  const t = useTranslations("document");
  const region = useRef<HTMLDivElement>(null);
  return (
    <div className={cn(SPLIT, "flex flex-col")}>
      <div className="bg-panel max-lg:border-b lg:order-last lg:border-l">
        {document.status === "FAILED" ? (
          <FailureNotice document={document} />
        ) : (
          <p role="status" className="px-4 py-4">
            {t("reading")}
          </p>
        )}
      </div>
      <DocumentViewer {...fileOf(document)} pages={undefined} wordsFailed={false} regionRef={region} className="max-lg:flex-1" />
    </div>
  );
}
