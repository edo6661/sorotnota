"use client";

import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useRef, useState, type KeyboardEvent } from "react";
import { flushSync } from "react-dom";
import { Button, buttonClass } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useDocument } from "@/features/documents/api/documents";
import { useErrorText } from "@/features/documents/components/error-text";
import { FailureNotice } from "@/features/documents/components/failure-notice";
import { StatusLabel } from "@/features/documents/components/status-label";
import { toApiError } from "@/lib/api-client";
import { cn } from "@/lib/cn";
import type { DocumentDetail } from "@/shared/documents";
import { parsePath, sourceAt } from "../active-source";
import { useDocumentPages } from "../api/pages";
import { DocumentViewer } from "../viewer/document-viewer";
import { ReadOnlyValues } from "./read-only-values";

const SPLIT = "min-h-0 flex-1 lg:grid lg:grid-rows-[minmax(0,1fr)] lg:grid-cols-[52fr_48fr] xl:grid-cols-[58fr_42fr]";
const TABS = ["document", "data"] as const;
type Tab = (typeof TABS)[number];

export function ReviewView({ id }: { id: string }) {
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
    // the panes scroll on their own, so the screen itself has a fixed height below the top bar
    <div className="flex h-[calc(100dvh-3rem)] max-sm:h-[calc(100dvh-3.25rem)] min-h-96 flex-col">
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
        ) : error ? null : (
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
      {!document ? null : document.status === "QUEUED" || document.status === "PROCESSING" || document.status === "FAILED" ? <Unread document={document} /> : <Review key={document.id} document={document} />}
    </div>
  );
}

const fileOf = (document: DocumentDetail) => ({ fileUrl: `/api/v1/documents/${document.id}/file`, mimeType: document.mimeType, pageCount: document.pageCount });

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

function Review({ document }: { document: DocumentDetail }) {
  const t = useTranslations("review");
  const field = useTranslations("field");
  const region = useRef<HTMLDivElement>(null);
  const data = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<string | null>(null);
  // only narrow screens show one part at a time
  const [tab, setTab] = useState<Tab>("data");
  const pages = useDocumentPages(document.id, true);

  function labelOf(path: string): string {
    const target = parsePath(path);
    if (!target) return "";
    return target.kind === "header" ? field(target.key) : field("inLine", { field: field(target.key), line: document.lineItems.findIndex((line) => line.id === target.lineId) + 1 });
  }
  const source = active === null ? null : { key: active, label: labelOf(active), wordIds: sourceAt(document, active)?.wordIds ?? [] };

  function backToField() {
    // the field can only take the focus once its tab is visible
    flushSync(() => setTab("data"));
    data.current?.querySelector<HTMLElement>(`[data-field="${CSS.escape(active ?? "")}"]`)?.focus();
  }
  function onTabKey(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const next = tab === "data" ? "document" : "data";
    setTab(next);
    window.document.getElementById(`tab-${next}`)?.focus();
  }

  return (
    <>
      <div role="tablist" aria-label={t("parts")} className="flex border-b bg-panel lg:hidden">
        {TABS.map((name) => (
          <button
            key={name}
            id={`tab-${name}`}
            type="button"
            role="tab"
            aria-selected={tab === name}
            aria-controls={`panel-${name}`}
            tabIndex={tab === name ? 0 : -1}
            onClick={() => setTab(name)}
            onKeyDown={onTabKey}
            className={cn("min-h-11 flex-1 border-b-2 px-4 focus-visible:-outline-offset-2", tab === name ? "border-ink font-[620]" : "border-transparent text-muted")}
          >
            {t(name)}
          </button>
        ))}
      </div>
      <div className={cn(SPLIT, "flex flex-col")}>
        <div id="panel-document" role="tabpanel" aria-labelledby="tab-document" className={cn("flex min-h-0 min-w-0 flex-col max-lg:flex-1", tab !== "document" && "max-lg:hidden")}>
          {source ? (
            <button type="button" onClick={backToField} className="flex min-h-11 items-center gap-1 border-b bg-panel px-3 text-left lg:hidden">
              <ChevronLeft aria-hidden size={16} strokeWidth={1.75} className="shrink-0" />
              {t("backTo", { field: source.label })}
            </button>
          ) : null}
          <DocumentViewer {...fileOf(document)} pages={pages.data} wordsFailed={pages.isError} source={source} regionRef={region} className="flex-1" />
        </div>
        <div id="panel-data" ref={data} role="tabpanel" aria-labelledby="tab-data" className={cn("min-h-0 min-w-0 overflow-y-auto bg-panel max-lg:flex-1 lg:border-l", tab !== "data" && "max-lg:hidden")}>
          <ReadOnlyValues
            document={document}
            active={active}
            onActivate={setActive}
            onShowSource={(path) => {
              setActive(path);
              setTab("document");
            }}
          />
        </div>
      </div>
    </>
  );
}
