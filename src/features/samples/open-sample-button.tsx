"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Button, type ButtonVariant } from "@/components/ui/button";
import { useOpenSample } from "@/features/documents/api/documents";
import { useErrorText } from "@/features/documents/components/error-text";
import { toApiError } from "@/lib/api-client";
import { cn } from "@/lib/cn";

type Props = { sampleKey: string; label: string; describedBy?: string; variant?: ButtonVariant; className?: string };

export function OpenSampleButton({ sampleKey, label, describedBy, variant, className }: Props) {
  const t = useTranslations("samples");
  const errorText = useErrorText();
  const router = useRouter();
  const open = useOpenSample();
  // stays busy until the review page is on screen
  const [leaving, startLeaving] = useTransition();
  return (
    <div className={cn("flex flex-col items-start gap-1.5", className)}>
      <Button
        variant={variant}
        pending={open.isPending || leaving}
        aria-describedby={describedBy}
        onClick={() => open.mutate(sampleKey, { onSuccess: ({ document }) => startLeaving(() => router.push(`/documents/${document.id}`)) })}
      >
        {label}
      </Button>
      {open.error ? (
        <p role="alert" className="max-w-[44ch] text-stop">
          {t("openFailed")} {errorText(toApiError(open.error))}
        </p>
      ) : null}
    </div>
  );
}
