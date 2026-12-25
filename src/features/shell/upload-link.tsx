"use client";

import { FileUp } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { buttonClass } from "@/components/ui/button";
import { useUploads } from "@/features/documents/upload-context";

export function UploadLink() {
  const t = useTranslations("shell");
  const { setPanelOpen } = useUploads();
  return (
    <Link href="/inbox" onClick={() => setPanelOpen(true)} className={buttonClass("secondary", "ml-1 max-sm:hidden")}>
      <FileUp aria-hidden size={16} strokeWidth={1.75} />
      {t("upload")}
    </Link>
  );
}
