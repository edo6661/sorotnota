"use client";

import { Check, FileUp, LoaderCircle, OctagonX, X } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { OpenSampleButton } from "@/features/samples/open-sample-button";
import { formatBytes } from "@/lib/format";
import { useQuota } from "../api/documents";
import { useUploads } from "../upload-context";
import type { UploadItem } from "../upload-queue";
import { useErrorText } from "./error-text";

const ACCEPT = "application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png";
const RETRYABLE = new Set(["NETWORK_ERROR", "RATE_LIMITED", "SERVICE_UNAVAILABLE", "INTERNAL_ERROR", "WORKSPACE_REQUIRED"]);

export function UploadPanel({ closable }: { closable: boolean }) {
  const t = useTranslations("upload");
  const samples = useTranslations("samples");
  const input = useRef<HTMLInputElement>(null);
  const { items, queue, setPanelOpen } = useUploads();
  const { data: quota } = useQuota();
  const staged = items.filter((item) => item.state === "staged").length;
  const busy = items.some((item) => item.state === "waiting" || item.state === "uploading");
  const left = quota ? Math.max(0, quota.limit - quota.used) : null;

  return (
    <section aria-labelledby="upload-title" className="rounded-panel border bg-panel">
      <div className="flex items-start gap-4 px-4 pt-3">
        <h2 id="upload-title" className="type-title flex-1">
          {t("title")}
        </h2>
        {closable ? (
          <button type="button" aria-label={t("close")} onClick={() => { queue.clearFinished(); setPanelOpen(false); }} className="-mr-2 inline-flex size-8 items-center justify-center rounded-control text-muted hover:text-ink pointer-coarse:size-11">
            <X aria-hidden size={16} strokeWidth={1.75} />
          </button>
        ) : null}
      </div>
      <div className="grid gap-x-10 gap-y-4 px-4 pt-1 pb-4 lg:grid-cols-[auto_minmax(0,1fr)] lg:items-start">
        <div className="flex flex-col items-start gap-2">
          <input
            ref={input}
            type="file"
            multiple
            accept={ACCEPT}
            className="sr-only"
            tabIndex={-1}
            aria-label={t("choose")}
            onChange={(event) => {
              queue.add([...(event.target.files ?? [])], true);
              event.target.value = "";
            }}
          />
          <div className="flex flex-wrap items-center gap-2 max-sm:w-full">
            {staged > 0 ? (
              <Button variant="primary" className="max-sm:flex-1" onClick={() => queue.start()}>
                {t("startStaged", { count: staged })}
              </Button>
            ) : null}
            <Button variant={staged > 0 || quota?.uploadsAvailable === false ? "secondary" : "primary"} className="max-sm:flex-1" onClick={() => input.current?.click()} disabled={quota?.uploadsAvailable === false}>
              <FileUp aria-hidden size={16} strokeWidth={1.75} />
              {t("choose")}
            </Button>
          </div>
          <p className="text-muted">{t("limits")}</p>
          {quota && !quota.uploadsAvailable ? (
            <>
              <p role="status" className="max-w-[44ch] text-warn">
                {t("unavailable")}
              </p>
              {/* the empty inbox already offers one */}
              {closable ? (
                <div className="flex flex-wrap">
                  <OpenSampleButton sampleKey="wrong-total-receipt" label={samples("try")} variant="primary" />
                </div>
              ) : null}
            </>
          ) : left !== null ? (
            <p className="text-muted">{t("left", { count: left, limit: quota!.limit })}</p>
          ) : null}
        </div>
        <div className="max-w-[68ch]">
          <p className="font-[620]">{t("privacyTitle")}</p>
          <p className="mt-0.5 text-muted">{t("privacy")}</p>
        </div>
      </div>
      {items.length > 0 ? (
        <div className="border-t">
          <ul aria-label={t("files")} aria-live="polite" className="divide-y">
            {items.map((item) => (
              <UploadRow key={item.id} item={item} onRetry={queue.canRetry(item.id) ? () => queue.retry(item.id) : undefined} />
            ))}
          </ul>
          {busy ? null : (
            <div className="border-t px-4 py-2">
              <Button variant="quiet" className="-ml-3.5" onClick={() => queue.clearFinished()}>
                {t("clear")}
              </Button>
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}

function UploadRow({ item, onRetry }: { item: UploadItem; onRetry?: () => void }) {
  const t = useTranslations("upload");
  const errorText = useErrorText();
  const failed = item.state === "failed" && item.error ? item.error : null;
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2">
      <span className="min-w-0 flex-1 basis-48 truncate" title={item.name}>
        {item.name} <span className="text-muted">{formatBytes(item.size)}</span>
      </span>
      <span className={cn("inline-flex items-start gap-1.5", failed ? "text-stop" : "text-muted")}>
        {item.state === "uploading" ? <LoaderCircle aria-hidden size={16} strokeWidth={1.75} className="mt-0.5 shrink-0 animate-spin" /> : null}
        {item.state === "done" ? <Check aria-hidden size={16} strokeWidth={1.75} className="mt-0.5 shrink-0" /> : null}
        {failed ? <OctagonX aria-hidden size={16} strokeWidth={1.75} className="mt-0.5 shrink-0" /> : null}
        {failed ? errorText(failed) : t(`state.${item.state}`)}
      </span>
      {item.documentId ? (
        <Link href={`/documents/${item.documentId}`} className="underline">
          {t("open")}
        </Link>
      ) : null}
      {failed && onRetry && RETRYABLE.has(failed.code) ? (
        <button type="button" onClick={onRetry} className="underline">
          {t("retry")}
        </button>
      ) : null}
    </li>
  );
}
