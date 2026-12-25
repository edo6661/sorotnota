"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode, type RefObject } from "react";

type Props = { open: boolean; onClose: () => void; title: string; closeLabel: string; children: ReactNode; footer?: ReactNode; initialFocusRef?: RefObject<HTMLElement | null> };

export function Dialog({ open, onClose, title, closeLabel, children, footer, initialFocusRef }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      // the browser would focus the close button first
      initialFocusRef?.current?.focus();
    }
    if (!open && dialog.open) dialog.close();
  }, [open, initialFocusRef]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onPointerDown={(event) => {
        // the dialog element itself is only hit on its backdrop, because the content fills it
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
      className="m-auto w-[min(30rem,calc(100vw-2rem))] rounded-overlay border border-overlay-line bg-panel p-0 text-ink shadow-overlay backdrop:bg-(--scrim) open:animate-fade"
    >
      {open ? (
        <div className="flex max-h-[calc(100dvh-4rem)] flex-col">
          <div className="flex items-start justify-between gap-4 px-6 pt-5">
            <h2 id={titleId} className="type-title min-w-0 wrap-anywhere">
              {title}
            </h2>
            <button type="button" aria-label={closeLabel} onClick={() => ref.current?.close()} className="-mt-1 -mr-2 inline-flex size-8 shrink-0 items-center justify-center rounded-control text-muted hover:text-ink pointer-coarse:size-11">
              <X aria-hidden size={16} strokeWidth={1.75} />
            </button>
          </div>
          <div className="min-h-0 overflow-y-auto px-6 py-4">{children}</div>
          {footer ? <div className="flex flex-wrap justify-end gap-2 px-6 pb-5">{footer}</div> : null}
        </div>
      ) : null}
    </dialog>
  );
}
