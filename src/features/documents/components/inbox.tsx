"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { ExportError, ExportMenu, useExport } from "@/features/export/export-menu";
import { OpenSampleButton } from "@/features/samples/open-sample-button";
import { toApiError } from "@/lib/api-client";
import { cn } from "@/lib/cn";
import type { DocumentList, DocumentListItem } from "@/shared/documents";
import { DOCUMENT_STATUSES, type DocumentStatus } from "@/shared/vocabulary";
import { useDocuments, useQuota, useRetryDocument } from "../api/documents";
import { useUploads } from "../upload-context";
import { DeleteDialog } from "./delete-dialog";
import { DocumentTable, DocumentTableSkeleton } from "./document-table";
import { useErrorText } from "./error-text";
import { UploadPanel } from "./upload-panel";

const TABS: DocumentStatus[] = ["NEEDS_REVIEW", "APPROVED", "REJECTED", "FAILED", "QUEUED", "PROCESSING"];

function hrefFor(status: DocumentStatus | null, cursor: string | null = null): string {
  const query = new URLSearchParams();
  if (status) query.set("status", status);
  if (cursor) query.set("cursor", cursor);
  return query.size > 0 ? `/inbox?${query}` : "/inbox";
}

export function Inbox() {
  const t = useTranslations("inbox");
  const errorText = useErrorText();
  const params = useSearchParams();
  const requested = params.get("status") as DocumentStatus | null;
  const status = requested && DOCUMENT_STATUSES.includes(requested) ? requested : null;
  const cursor = params.get("cursor");
  const { data, error, isPending, isPlaceholderData, refetch, isRefetching } = useDocuments({ status, cursor });
  const { panelOpen, setPanelOpen, items: uploads } = useUploads();
  const retry = useRetryDocument();
  const exporting = useExport();
  const [deleting, setDeleting] = useState<DocumentListItem | null>(null);
  const dragging = useDroppedFiles();
  useFinishedToasts(data);

  const total = data ? Object.values(data.counts).reduce((sum, count) => sum + count, 0) : 0;
  const empty = data !== undefined && total === 0 && !error;
  const showPanel = panelOpen || empty || uploads.length > 0;

  return (
    <div className="relative flex flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
        <h1 className="type-headline">{t("title")}</h1>
        {total > 0 ? <p className="text-muted">{t("documentCount", { count: total })}</p> : null}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {total > 0 ? <ExportMenu approved={data?.counts.APPROVED ?? 0} run={exporting} /> : null}
          {showPanel ? null : (
            <Button variant="primary" onClick={() => setPanelOpen(true)}>
              {t("upload")}
            </Button>
          )}
        </div>
      </div>

      {showPanel ? (
        <div className="px-4 pb-4">
          {empty ? (
            <div className="mb-4">
              <p className="mb-3">{t("emptyLead")}</p>
              <div className="flex flex-wrap">
                <TrySample />
              </div>
            </div>
          ) : null}
          <UploadPanel closable={!empty} />
        </div>
      ) : null}

      {total > 0 ? (
        <nav aria-label={t("filter")} className="flex overflow-x-auto border-y bg-panel px-2">
          <FilterLink status={null} active={status === null} label={t("all")} count={total} />
          {TABS.map((value) => (data!.counts[value] > 0 || value === status || value === "NEEDS_REVIEW" || value === "APPROVED" ? <StatusFilter key={value} status={value} active={status === value} count={data!.counts[value]} /> : null))}
        </nav>
      ) : null}

      <ExportError run={exporting} />
      {retry.error ? (
        <p role="alert" className="border-b bg-stop-tint px-4 py-2 text-stop">
          {t("retryFailed")} {errorText(toApiError(retry.error))}
        </p>
      ) : null}

      {error ? (
        <div role="alert" className="flex flex-wrap items-center gap-x-4 gap-y-2 border-y bg-stop-tint px-4 py-3">
          <p>{errorText(toApiError(error))}</p>
          <Button pending={isRefetching} onClick={() => void refetch()}>
            {t("tryAgain")}
          </Button>
        </div>
      ) : null}

      {isPending ? <DocumentTableSkeleton /> : null}
      {data && data.items.length > 0 ? <DocumentTable items={data.items} stale={isPlaceholderData} onRetry={(item) => retry.mutate(item.id)} onDelete={setDeleting} /> : null}
      {data && data.items.length === 0 && total > 0 ? (
        <div className="px-4 py-10">
          <p className="type-title">{status ? <EmptyFilter status={status} /> : t("emptyPage")}</p>
          <Link href="/inbox" className={buttonClass("secondary", "mt-3")}>
            {t("showAll")}
          </Link>
        </div>
      ) : null}

      {data && (data.nextCursor || cursor) ? (
        <nav aria-label={t("pages")} className="flex justify-end gap-2 px-4 py-3">
          {cursor ? (
            <Link href={hrefFor(status)} className={buttonClass("secondary")}>
              {t("firstPage")}
            </Link>
          ) : null}
          {data.nextCursor ? (
            <Link href={hrefFor(status, data.nextCursor)} className={buttonClass("secondary")}>
              {t("nextPage")}
            </Link>
          ) : null}
        </nav>
      ) : null}

      {dragging ? (
        <div aria-hidden className="pointer-events-none fixed inset-2 z-40 flex items-center justify-center rounded-panel border-2 border-dashed border-ink bg-panel/85">
          <p className="type-headline">{t("dropHere")}</p>
        </div>
      ) : null}
      <DeleteDialog document={deleting} onClose={() => setDeleting(null)} />
    </div>
  );
}

function TrySample() {
  const t = useTranslations("samples");
  const { data: quota } = useQuota();
  // the main way on when nothing can be uploaded
  return <OpenSampleButton sampleKey="wrong-total-receipt" label={t("try")} variant={quota?.uploadsAvailable === false ? "primary" : "secondary"} />;
}

function EmptyFilter({ status }: { status: DocumentStatus }) {
  const t = useTranslations();
  return t("inbox.emptyFilter", { status: t(`status.${status}`).toLowerCase() });
}

function StatusFilter({ status, active, count }: { status: DocumentStatus; active: boolean; count: number }) {
  const t = useTranslations("status");
  return <FilterLink status={status} active={active} label={t(status)} count={count} />;
}

function FilterLink({ status, active, label, count }: { status: DocumentStatus | null; active: boolean; label: string; count: number }) {
  return (
    <Link
      href={hrefFor(status)}
      aria-current={active ? "true" : undefined}
      className={cn("-mb-px flex h-10 shrink-0 items-center gap-1.5 border-b-2 px-2.5 whitespace-nowrap pointer-coarse:h-11", active ? "border-ink text-ink" : "border-transparent text-muted hover:text-ink")}
    >
      {label} <span className="type-value font-normal">{count}</span>
    </Link>
  );
}

// the notice must be on screen before anything is sent, so a drop on a closed panel only stages the files
function useDroppedFiles(): boolean {
  const { queue, setPanelOpen } = useUploads();
  const [dragging, setDragging] = useState(false);
  useEffect(() => {
    let depth = 0;
    const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes("Files") ?? false;
    const enter = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      depth += 1;
      setDragging(true);
    };
    const leave = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDragging(false);
    };
    const over = (event: DragEvent) => {
      if (hasFiles(event)) event.preventDefault();
    };
    const drop = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      depth = 0;
      setDragging(false);
      const files = [...(event.dataTransfer?.files ?? [])];
      if (files.length === 0) return;
      const noticeShown = document.getElementById("upload-title") !== null;
      setPanelOpen(true);
      queue.add(files, noticeShown);
    };
    const listeners = { dragenter: enter, dragleave: leave, dragover: over, drop };
    for (const [name, listener] of Object.entries(listeners)) window.addEventListener(name, listener as EventListener);
    return () => {
      for (const [name, listener] of Object.entries(listeners)) window.removeEventListener(name, listener as EventListener);
    };
  }, [queue, setPanelOpen]);
  return dragging;
}

function useFinishedToasts(data: DocumentList | undefined) {
  const t = useTranslations("inbox");
  const toast = useToast();
  const previous = useRef(new Map<string, DocumentStatus>());
  useEffect(() => {
    if (!data) return;
    for (const item of data.items) {
      const before = previous.current.get(item.id);
      if ((before === "QUEUED" || before === "PROCESSING") && (item.status === "NEEDS_REVIEW" || item.status === "FAILED")) {
        toast(
          <>
            {t(item.status === "FAILED" ? "toastFailed" : "toastReady", { name: item.originalFilename })}{" "}
            <Link href={`/documents/${item.id}`} className="underline">
              {t("open")}
            </Link>
          </>,
        );
      }
      previous.current.set(item.id, item.status);
    }
  }, [data, t, toast]);
}
