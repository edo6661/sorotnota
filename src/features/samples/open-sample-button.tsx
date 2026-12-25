"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Button, type ButtonVariant } from "@/components/ui/button";
import { useOpenSample } from "@/features/documents/api/documents";
import { useErrorText } from "@/features/documents/components/error-text";
import { toApiError } from "@/lib/api-client";

type Props = { sampleKey: string; label: string; describedBy?: string; variant?: ButtonVariant };

export function OpenSampleButton({ sampleKey, label, describedBy, variant }: Props) {
  const t = useTranslations("samples");
  const errorText = useErrorText();
  const router = useRouter();
  const open = useOpenSample();
  // stays busy until the review page is on screen
  const [leaving, startLeaving] = useTransition();
  // the parent is a wrapping row, so an error takes the line below all of its buttons
  return (
    <>
      <Button
        variant={variant}
        pending={open.isPending || leaving}
        aria-describedby={describedBy}
        onClick={() => open.mutate(sampleKey, { onSuccess: ({ document }) => startLeaving(() => router.push(`/documents/${document.id}`)) })}
      >
        {label}
      </Button>
      {open.error ? (
        <p role="alert" className="order-last max-w-[60ch] basis-full text-stop">
          {t("openFailed")} {errorText(toApiError(open.error))}
        </p>
      ) : null}
    </>
  );
}
