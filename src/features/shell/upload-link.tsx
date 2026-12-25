"use client";

import { FileUp } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { buttonClass } from "@/components/ui/button";
import { useUploads } from "@/features/documents/upload-context";

// opens the inbox with its upload panel, also when documents are already there
export function UploadLink({ className, children }: { className?: string; children?: ReactNode }) {
  const t = useTranslations("shell");
  const { setPanelOpen } = useUploads();
  return (
    <Link href="/inbox" onClick={() => setPanelOpen(true)} className={buttonClass("secondary", className)}>
      {children ?? (
        <>
          <FileUp aria-hidden size={16} strokeWidth={1.75} />
          {t("upload")}
        </>
      )}
    </Link>
  );
}
