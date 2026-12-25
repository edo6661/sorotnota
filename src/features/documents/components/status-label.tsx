import { Ban, Check, Clock, LoaderCircle, OctagonX, ScanEye, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/cn";
import type { DocumentStatus } from "@/shared/vocabulary";

const STATUS: Record<DocumentStatus, { icon: LucideIcon; className: string; iconClassName?: string }> = {
  QUEUED: { icon: Clock, className: "text-muted" },
  PROCESSING: { icon: LoaderCircle, className: "text-ink", iconClassName: "animate-spin" },
  NEEDS_REVIEW: { icon: ScanEye, className: "font-[620] text-ink" },
  APPROVED: { icon: Check, className: "text-ok" },
  REJECTED: { icon: Ban, className: "text-muted" },
  FAILED: { icon: OctagonX, className: "text-stop" },
};

export function StatusLabel({ status, className }: { status: DocumentStatus; className?: string }) {
  const t = useTranslations("status");
  const { icon: Icon, className: tone, iconClassName } = STATUS[status];
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap", tone, className)}>
      <Icon aria-hidden size={16} strokeWidth={1.75} className={cn("shrink-0", iconClassName)} />
      {t(status)}
    </span>
  );
}
