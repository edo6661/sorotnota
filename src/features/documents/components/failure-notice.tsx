"use client";

import { OctagonX } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Button, buttonClass } from "@/components/ui/button";
import { toApiError } from "@/lib/api-client";
import type { DocumentDetail } from "@/shared/documents";
import type { FailureReason } from "@/shared/vocabulary";
import { useRetryDocument } from "../api/documents";
import { useUploads } from "../upload-context";
import { useErrorText } from "./error-text";

const CAN_RETRY: ReadonlySet<FailureReason> = new Set(["AI_UNAVAILABLE", "QUOTA_EXCEEDED", "PROCESSING_ERROR"]);

export function FailureNotice({ document }: { document: DocumentDetail }) {
  const t = useTranslations("failure");
  const errorText = useErrorText();
  const retry = useRetryDocument();
  const { setPanelOpen } = useUploads();
  const reason = document.failureReason ?? "PROCESSING_ERROR";
  return (
    <div className="px-4 py-4">
      <h2 className="type-title flex items-center gap-2 text-stop">
        <OctagonX aria-hidden size={16} strokeWidth={1.75} />
        {t("title")}
      </h2>
      <p className="mt-1 max-w-[65ch]">{t(`reason.${reason}`)}</p>
      <div className="mt-4">
        {CAN_RETRY.has(reason) ? (
          <Button variant="primary" pending={retry.isPending} onClick={() => retry.mutate(document.id)}>
            {t(document.source === "SAMPLE" ? "retrySample" : "retryUpload")}
          </Button>
        ) : (
          <Link href="/inbox" onClick={() => setPanelOpen(true)} className={buttonClass("primary")}>
            {t(reason === "TOO_MUCH_CONTENT" ? "uploadShorter" : "uploadAnother")}
          </Link>
        )}
      </div>
      {retry.error ? (
        <p role="alert" className="mt-3 max-w-[65ch] text-stop">
          {errorText(toApiError(retry.error))}
        </p>
      ) : null}
    </div>
  );
}
