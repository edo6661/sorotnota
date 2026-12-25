"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";

const DURATION_MS = 5_000;

type Toast = { id: number; content: ReactNode };
const ToastContext = createContext<(content: ReactNode) => void>(() => undefined);

// only for finished background events; errors stay next to their cause
export function useToast() {
  return useContext(ToastContext);
}

function ToastItem({ toast, onDone }: { toast: Toast; onDone: (id: number) => void }) {
  const t = useTranslations("common");
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const paused = hovered || focused;
  useEffect(() => {
    if (paused) return;
    const timer = setTimeout(() => onDone(toast.id), DURATION_MS);
    return () => clearTimeout(timer);
  }, [paused, onDone, toast.id]);
  return (
    <div
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      className="pointer-events-auto flex animate-fade items-start gap-3 rounded-overlay border border-overlay-line bg-panel py-2.5 pr-2 pl-4 shadow-overlay"
    >
      <div className="min-w-0 flex-1 py-0.5 wrap-anywhere">{toast.content}</div>
      <button type="button" aria-label={t("dismiss")} onClick={() => onDone(toast.id)} className="inline-flex size-6 shrink-0 items-center justify-center rounded-control text-muted hover:text-ink pointer-coarse:size-11">
        <X aria-hidden size={16} strokeWidth={1.75} />
      </button>
    </div>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(0);
  const show = useCallback((content: ReactNode) => {
    nextId.current += 1;
    const id = nextId.current;
    setToasts((current) => [...current.slice(-2), { id, content }]);
  }, []);
  const remove = useCallback((id: number) => setToasts((current) => current.filter((toast) => toast.id !== id)), []);
  return (
    <ToastContext value={show}>
      {children}
      <div role="status" aria-atomic="false" className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-[min(22rem,calc(100vw-2rem))] flex-col gap-2">
        {toasts.map((toast) => (
          <ToastItem key={toast.id} toast={toast} onDone={remove} />
        ))}
      </div>
    </ToastContext>
  );
}
