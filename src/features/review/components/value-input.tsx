"use client";

import { useTranslations } from "next-intl";
import { useRef, type ComponentProps, type KeyboardEvent } from "react";
import { cn } from "@/lib/cn";
import type { Value } from "@/shared/correct";
import type { FlagLevel } from "@/shared/validation";
import { CURRENCIES } from "@/shared/vocabulary";
import { kindOf } from "../fields";
import { focusField, messageId, useIsActive, useReview, useTyping } from "../review-context";

type Props = {
  path: string;
  // how the saved value looks, and the value itself for Escape
  shown: string;
  value: Value;
  level: FlagLevel | null;
  hasSource: boolean;
  hasMessage: boolean;
  label?: string;
  id?: string;
  required?: boolean;
  cell?: boolean;
};

export function ValueInput({ path, shown, value, level, hasSource, hasMessage, label, id, required, cell }: Props) {
  const t = useTranslations("field");
  const { session, goNext } = useReview();
  const active = useIsActive(path);
  const typing = useTyping(path);
  const before = useRef(value);
  const kind = kindOf(path);

  function onKeyDown(event: KeyboardEvent<HTMLInputElement | HTMLSelectElement>) {
    if (event.nativeEvent.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === "Enter") {
      event.preventDefault();
      if (session.commit(path)) goNext(path);
    } else if (event.key === "Escape") {
      // first the typed text, then a value that was already chosen since the field got the focus
      if (session.forget(path) || before.current === value) return;
      session.set(path, { value: before.current });
    } else if (cell && (event.key === "ArrowUp" || event.key === "ArrowDown")) {
      const [, lineId, key] = path.split(".");
      const lines = session.getSnapshot().document.lineItems;
      const target = lines[lines.findIndex((line) => line.id === lineId) + (event.key === "ArrowUp" ? -1 : 1)];
      event.preventDefault();
      if (target) focusField(`lineItems.${target.id}.${key}`);
    }
  }

  const shared = {
    id,
    "data-field": path,
    "aria-label": label,
    "aria-required": required || undefined,
    "aria-invalid": typing?.problem || level === "BLOCKING" ? true : undefined,
    "aria-describedby": hasMessage || typing?.problem ? messageId(path) : undefined,
    onFocus: () => {
      before.current = value;
      session.activate(path);
    },
    onBlur: () => void session.commit(path),
    onKeyDown,
    className: cn(
      "type-value h-8 w-full min-w-0 rounded-control border bg-panel px-2 text-ink hover:border-ink pointer-coarse:h-11 pointer-coarse:text-[1rem]",
      cell && !level && !typing?.problem ? "border-transparent focus:border-control" : "border-control",
      (kind === "amount" || kind === "quantity") && "text-right",
      level === "BLOCKING" || typing?.problem ? "border-2 border-stop" : level === "WARNING" ? "border-warn" : null,
      active && hasSource && "bg-source text-source-ink caret-source-ink",
    ),
  } satisfies ComponentProps<"input"> & ComponentProps<"select"> & { "data-field": string };

  if (kind === "currency") {
    return (
      <select {...shared} value={typeof value === "string" ? value : ""} onChange={(event) => session.set(path, { value: event.target.value || null })}>
        <option value="">{t("choose")}</option>
        {CURRENCIES.map((currency) => (
          <option key={currency} value={currency}>
            {currency}
          </option>
        ))}
      </select>
    );
  }
  return (
    <input
      {...shared}
      type={kind === "date" ? "date" : "text"}
      inputMode={kind === "amount" || kind === "quantity" ? "decimal" : undefined}
      autoComplete="off"
      spellCheck={false}
      value={typing?.text ?? (kind === "date" ? (value ?? "").toString() : shown)}
      onChange={(event) => session.type(path, event.target.value)}
    />
  );
}
