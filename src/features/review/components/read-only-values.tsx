"use client";

import { useLocale, useTranslations } from "next-intl";
import { Fragment } from "react";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/format";
import type { DocumentDetail } from "@/shared/documents";
import type { FieldSource } from "@/shared/extraction";
import { formatMoney } from "@/shared/money";
import type { Flag } from "@/shared/validation";
import { useValueText } from "../use-value-text";
import { FieldMessage } from "./field-message";
import { SourceNote, sourceState } from "./source-note";

const HEADER = ["vendor", "documentNumber", "issueDate", "dueDate", "currency"] as const;
const AMOUNTS = ["subtotal", "discount", "tax", "serviceCharge", "total"] as const;
const LINE = ["description", "quantity", "unitPrice", "lineTotal"] as const;

type Props = { document: DocumentDetail; flags: Flag[]; textOf: (flag: Flag) => string; active: string | null; onActivate: (path: string) => void; onShowSource: (path: string) => void };

// each value is a button, so its source can be shown with the keyboard as well
export function ReadOnlyValues({ document, flags, textOf, active, onActivate, onShowSource }: Props) {
  const t = useTranslations("field");
  const locale = useLocale();
  const valueText = useValueText(document.fields.currency);
  const { fields, sources, lineItems } = document;
  const money = (value: number | null) => (value === null ? null : formatMoney(value, fields.currency));

  // a changed value never hides what was read first
  const firstReading = (key: (typeof HEADER)[number] | (typeof AMOUNTS)[number]) => {
    const original = document.original?.fields[key];
    if (sources[key]?.origin !== "USER" || !original || original.value === fields[key]) return null;
    return <p className="type-label px-1 text-muted">{t("aiRead", { value: original.raw !== null && original.value === null ? original.raw : valueText(key, original.value) })}</p>;
  };

  const row = (key: (typeof HEADER)[number] | (typeof AMOUNTS)[number], text: string | null) => (
    <div key={key} className="grid grid-cols-[minmax(7rem,10rem)_minmax(0,1fr)] items-baseline gap-x-4 gap-y-0.5 px-4 py-1.5">
      <dt className="flex flex-col gap-0.5">
        <span className="font-[520]">{t(key)}</span>
        <SourceNote state={sourceState(sources[key])} />
      </dt>
      <dd>
        <Value path={key} name={t(key)} text={text} source={sources[key]} active={active === key} onActivate={onActivate} onShowSource={onShowSource} />
        {firstReading(key)}
        <div className="px-1">
          <FieldMessage path={key} flags={flags.filter((flag) => flag.path === key)} textOf={textOf} />
        </div>
      </dd>
    </div>
  );

  return (
    <div className="divide-y">
      <dl className="py-2">{HEADER.map((key) => row(key, key === "issueDate" || key === "dueDate" ? (fields[key] ? formatDate(fields[key], locale) : null) : fields[key]))}</dl>
      {lineItems.length > 0 ? (
        <div className="overflow-x-auto">
          <table className="w-full">
            <caption className="sr-only">{t("lineItems")}</caption>
            <thead>
              <tr className="type-label text-muted">
                {LINE.map((key) => (
                  <th key={key} scope="col" className={cn("px-2 py-2 first:pl-4 last:pr-4", key === "description" ? "text-left" : "text-right")}>
                    {t(key)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lineItems.map((line, index) => (
                <Fragment key={line.id}>
                <tr className="border-t">
                  {LINE.map((key) => {
                    const path = `lineItems.${line.id}.${key}`;
                    const text = key === "unitPrice" || key === "lineTotal" ? money(line[key]) : line[key];
                    return (
                      <td key={key} className={cn("px-1 py-0.5 first:pl-3 last:pr-3", key === "description" ? "min-w-40" : "text-right")}>
                        <Value path={path} name={t("inLine", { field: t(key), line: index + 1 })} text={text} source={line.sources[key]} active={active === path} onActivate={onActivate} onShowSource={onShowSource} />
                      </td>
                    );
                  })}
                </tr>
                {LINE.map((key) => {
                  const path = `lineItems.${line.id}.${key}`;
                  const own = flags.filter((flag) => flag.path === path);
                  return own.length === 0 ? null : (
                    <tr key={path}>
                      <td colSpan={LINE.length} className="px-4 pb-1.5">
                        <FieldMessage path={path} flags={own} textOf={textOf} />
                      </td>
                    </tr>
                  );
                })}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <dl className="py-2">
        {AMOUNTS.map((key) => row(key, money(fields[key])))}
        <div className="grid grid-cols-[minmax(7rem,10rem)_minmax(0,1fr)] items-baseline gap-x-4 px-4 py-1.5">
          <dt className="flex flex-col gap-0.5">
            <span className="font-[520]">{t("taxIncluded")}</span>
            <SourceNote state={sourceState(sources.taxIncluded, true)} />
          </dt>
          <dd className="px-1">{t(fields.taxIncluded ? "yes" : "no")}</dd>
        </div>
      </dl>
    </div>
  );
}

function Value({ path, name, text, source, active, onActivate, onShowSource }: { path: string; name: string; text: string | null; source: FieldSource | undefined; active: boolean; onActivate: (path: string) => void; onShowSource: (path: string) => void }) {
  const t = useTranslations("field");
  const hasSource = (source?.wordIds.length ?? 0) > 0;
  return (
    <button
      type="button"
      aria-label={t("showSource", { field: name, value: text ?? t("empty") })}
      aria-pressed={active}
      onFocus={() => onActivate(path)}
      data-field={path}
      onClick={() => (hasSource ? onShowSource(path) : onActivate(path))}
      className={cn("type-value max-w-full rounded-control px-1 py-0.5 text-left wrap-anywhere pointer-coarse:min-h-11", active && hasSource ? "bg-source text-source-ink" : active ? "bg-desk" : "hover:bg-desk")}
    >
      {text ?? <span className="text-muted">{t("empty")}</span>}
    </button>
  );
}
