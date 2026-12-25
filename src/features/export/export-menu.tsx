"use client";

import { useMutation } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Menu, MenuItem, MenuNote } from "@/components/ui/menu";
import { useErrorText } from "@/features/documents/components/error-text";
import { toApiError } from "@/lib/api-client";
import { downloadExport, type ExportFormat } from "./download-export";

const FORMATS: ExportFormat[] = ["csv", "json"];

export function useExport(ids?: string[]) {
  return useMutation({ mutationFn: (format: ExportFormat) => downloadExport(format, ids) });
}

export function ExportMenu({ approved, run }: { approved: number; run: ReturnType<typeof useExport> }) {
  const t = useTranslations("export");
  if (approved === 0) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <span id="export-reason" className="text-muted">
          {t("nothingApproved")}
        </span>
        <Button disabled aria-describedby="export-reason">
          {t("export")}
        </Button>
      </div>
    );
  }
  return (
    <Menu
      trigger={
        <Button pending={run.isPending}>
          {t("export")}
          <ChevronDown aria-hidden size={16} strokeWidth={1.75} />
        </Button>
      }
    >
      <MenuNote>{t("approvedOnly", { count: approved })}</MenuNote>
      {FORMATS.map((format) => (
        <MenuItem key={format} onSelect={() => run.mutate(format)}>
          {t(`format.${format}`)}
        </MenuItem>
      ))}
    </Menu>
  );
}

export function ExportError({ run }: { run: ReturnType<typeof useExport> }) {
  const t = useTranslations("export");
  const errorText = useErrorText();
  if (!run.error) return null;
  const error = toApiError(run.error);
  return (
    <p role="alert" className="border-b bg-stop-tint px-4 py-2 text-stop">
      {errorText(error)}{" "}
      {error.code === "NOT_APPROVED" || error.code === "NOTHING_TO_EXPORT" ? (
        <Link href="/inbox?status=NEEDS_REVIEW" className="underline underline-offset-3">
          {t("showNeedsReview")}
        </Link>
      ) : null}
    </p>
  );
}
