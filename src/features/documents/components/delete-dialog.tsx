"use client";

import { useTranslations } from "next-intl";
import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { toApiError } from "@/lib/api-client";
import { useDeleteDocument } from "../api/documents";
import { useErrorText } from "./error-text";

type Props = { document: { id: string; originalFilename: string } | null; onClose: () => void; onDeleted?: () => void };

export function DeleteDialog({ document, onClose, onDeleted }: Props) {
  const t = useTranslations("deleteDialog");
  const errorText = useErrorText();
  const remove = useDeleteDocument();
  const cancel = useRef<HTMLButtonElement>(null);
  const close = () => {
    remove.reset();
    onClose();
  };
  return (
    <Dialog
      open={document !== null}
      onClose={close}
      initialFocusRef={cancel}
      closeLabel={t("cancel")}
      title={t("title", { name: document?.originalFilename ?? "" })}
      footer={
        <>
          <Button ref={cancel} onClick={close}>
            {t("cancel")}
          </Button>
          <Button
            variant="danger-filled"
            pending={remove.isPending}
            onClick={() => {
              if (!document) return;
              remove.mutate(document.id, {
                onSuccess: () => {
                  close();
                  onDeleted?.();
                },
                onError: (error) => {
                  // someone else already removed it, which is what was asked for
                  if (toApiError(error).code !== "NOT_FOUND") return;
                  close();
                  onDeleted?.();
                },
              });
            }}
          >
            {t("confirm")}
          </Button>
        </>
      }
    >
      <p>{t("detail")}</p>
      {remove.error ? (
        <p role="alert" className="mt-3 text-stop">
          {errorText(toApiError(remove.error))}
        </p>
      ) : null}
    </Dialog>
  );
}
