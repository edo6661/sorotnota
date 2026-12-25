"use client";

import { RotateCcw } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { cn } from "@/lib/cn";
import type { DocumentDetail } from "@/shared/documents";
import type { HeaderFieldKey } from "@/shared/extraction";
import { formatMoney } from "@/shared/money";
import type { Flag } from "@/shared/validation";
import { kindOf } from "../fields";
import { messageId, useIsActive, useReview } from "../review-context";
import { useValueText } from "../use-value-text";
import { FieldMessage } from "./field-message";
import { SourceNote, sourceState } from "./source-note";
import { ValueInput } from "./value-input";

const REQUIRED: ReadonlySet<string> = new Set(["vendor", "issueDate", "currency", "total"]);

type Props = { name: HeaderFieldKey; document: DocumentDetail; flags: Flag[]; textOf: (flag: Flag) => string; className?: string };

export function HeaderField({ name, document, flags, textOf, className }: Props) {
  const t = useTranslations("field");
  const { session, showSource } = useReview();
  const valueText = useValueText(document.fields.currency);
  const value = document.fields[name];
  const source = document.sources[name];
  const own = flags.filter((flag) => flag.path === name);
  const level = own.some((flag) => flag.level === "BLOCKING") ? "BLOCKING" : own.length > 0 ? "WARNING" : null;
  const hasSource = (source?.wordIds.length ?? 0) > 0;
  const original = document.original?.fields[name];
  const restorable = source?.origin === "USER" && original !== undefined && original.value !== value;
  const id = `field-${name}`;
  const isBoolean = kindOf(name) === "boolean";
  const ambiguous = source?.origin === "AI" && source.candidates.length === 2;

  const label = (
    <label htmlFor={id} className={cn("font-[520]", isBoolean && "inline-flex items-center pointer-coarse:min-h-11")}>
      {t(name)}
    </label>
  );
  return (
    <div className={cn("min-w-0", className)}>
      <div className="mb-1 flex min-h-5 flex-wrap items-center gap-x-2">
        {isBoolean ? (
          <span className="inline-flex items-center gap-2 pointer-coarse:min-h-11">
            <Checkbox id={id} path={name} checked={value === true} />
            {label}
          </span>
        ) : (
          label
        )}
        <SourceNote state={sourceState(source, isBoolean)} />
        {hasSource ? (
          <button type="button" onClick={() => showSource(name)} className="type-label ml-auto inline-flex min-h-11 items-center underline underline-offset-3 lg:hidden" aria-label={t("showSourceOf", { field: t(name) })}>
            {t("showSourceShort")}
          </button>
        ) : null}
      </div>
      {isBoolean ? null : ambiguous ? (
        <DateChoice id={id} path={name} blocking={level === "BLOCKING"} candidates={source.candidates} />
      ) : (
        <ValueInput id={id} path={name} value={value} shown={typeof value === "number" ? formatMoney(value, document.fields.currency) : String(value ?? "")} level={level} hasSource={hasSource} hasMessage={own.length > 0} required={REQUIRED.has(name)} />
      )}
      {/* the browser chooses the order of day and month in a date input, so the month name settles it */}
      {kindOf(name) === "date" && typeof value === "string" ? <p className="type-label mt-1 text-muted">{valueText(name, value)}</p> : null}
      <FieldMessage path={name} flags={own} textOf={textOf} />
      {restorable ? (
        <p className="type-label mt-1 flex flex-wrap items-center gap-x-2 text-muted">
          <span className="min-w-0 wrap-anywhere">{t("aiRead", { value: original.raw !== null && original.value === null ? original.raw : valueText(name, original.value) })}</span>
          {original.value === null ? null : (
            <button type="button" onClick={() => session.set(name, { value: original.value, wordIds: original.wordIds })} className="inline-flex items-center gap-1 text-ink underline underline-offset-3 pointer-coarse:min-h-11" aria-label={t("restoreOf", { field: t(name) })}>
              <RotateCcw aria-hidden size={14} strokeWidth={1.75} />
              {t("restore")}
            </button>
          )}
        </p>
      ) : null}
    </div>
  );
}

function Checkbox({ id, path, checked }: { id: string; path: string; checked: boolean }) {
  const { session, goNext } = useReview();
  return (
    <input
      id={id}
      type="checkbox"
      data-field={path}
      checked={checked}
      onFocus={() => session.activate(path)}
      onChange={(event) => session.set(path, { value: event.target.checked })}
      onKeyDown={(event) => {
        if (event.key !== "Enter" || event.ctrlKey || event.metaKey) return;
        event.preventDefault();
        goNext(path);
      }}
      className="size-4 accent-action pointer-coarse:size-6"
    />
  );
}

// the document can be read two ways, so nothing is chosen in advance
function DateChoice({ id, path, blocking, candidates }: { id: string; path: string; blocking: boolean; candidates: string[] }) {
  const t = useTranslations("field");
  const { session, goNext } = useReview();
  const active = useIsActive(path);
  const valueText = useValueText(null);
  const [other, setOther] = useState(false);
  if (other) return <ValueInput id={id} path={path} value={null} shown="" level="WARNING" hasSource hasMessage />;
  return (
    <div role="radiogroup" aria-label={t(path === "dueDate" ? "dueDate" : "issueDate")} aria-describedby={messageId(path)} className={cn("flex flex-wrap items-center gap-x-4 gap-y-1 rounded-control border px-2 py-1", blocking ? "border-2 border-stop" : "border-warn", active && "bg-source text-source-ink")}>
      {candidates.map((date, index) => (
        <label key={date} className="inline-flex min-h-6 items-center gap-2 pointer-coarse:min-h-11">
          <input
            id={index === 0 ? id : undefined}
            type="radio"
            name={`choice-${path}`}
            data-field={index === 0 ? path : undefined}
            className="size-4 accent-action pointer-coarse:size-6"
            checked={false}
            onFocus={() => session.activate(path)}
            onChange={() => {
              session.set(path, { value: date, wordIds: session.getSnapshot().document.sources[path === "dueDate" ? "dueDate" : "issueDate"]?.wordIds ?? [] });
              goNext(path);
            }}
          />
          {valueText(path, date)}
        </label>
      ))}
      <button type="button" onFocus={() => session.activate(path)} onClick={() => setOther(true)} className="type-label underline underline-offset-3 pointer-coarse:min-h-11">
        {t("otherDate")}
      </button>
    </div>
  );
}
