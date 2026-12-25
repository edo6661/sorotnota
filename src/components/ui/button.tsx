import { LoaderCircle } from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "@/lib/cn";

export type ButtonVariant = "primary" | "secondary" | "quiet" | "danger" | "danger-filled";

const VARIANTS: Record<ButtonVariant, string> = {
  primary: "border-transparent bg-action text-action-ink hover:bg-action-hover",
  secondary: "border-control bg-panel text-ink hover:border-ink",
  quiet: "border-transparent text-ink underline-offset-3 hover:underline",
  danger: "border-stop bg-panel text-stop hover:bg-stop-tint",
  "danger-filled": "border-transparent bg-stop text-panel hover:opacity-90",
};

export function buttonClass(variant: ButtonVariant = "secondary", className?: string): string {
  return cn(
    "type-body relative inline-flex h-8.5 shrink-0 items-center justify-center gap-2 rounded-control border px-3.5 font-[520] whitespace-nowrap pointer-coarse:h-11",
    "disabled:text-muted disabled:no-underline aria-disabled:cursor-default",
    variant !== "quiet" && "disabled:border-line disabled:bg-desk",
    VARIANTS[variant],
    className,
  );
}

type Props = ComponentProps<"button"> & { variant?: ButtonVariant; pending?: boolean };

// pending keeps the width and stays focusable, so focus is not lost when a request starts
export function Button({ variant, pending = false, className, children, onClick, type = "button", ...props }: Props) {
  return (
    <button {...props} type={type} aria-disabled={pending || undefined} aria-busy={pending || undefined} className={buttonClass(variant, className)} onClick={pending ? (event) => event.preventDefault() : onClick}>
      {pending ? <LoaderCircle aria-hidden size={16} strokeWidth={1.75} className="absolute animate-spin" /> : null}
      <span className={cn("inline-flex items-center gap-2", pending && "opacity-30")}>{children}</span>
    </button>
  );
}
