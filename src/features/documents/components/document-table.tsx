"use client";

import { Ellipsis, RotateCw, Trash2 } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Menu, MenuItem } from "@/components/ui/menu";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/format";
import type { DocumentListItem } from "@/shared/documents";
import { formatMoney } from "@/shared/money";
import { FlagCounts } from "./flag-counts";
import { StatusLabel } from "./status-label";

type RowActions = { onRetry: (item: DocumentListItem) => void; onDelete: (item: DocumentListItem) => void };

const HEAD = "type-label sticky top-0 z-10 h-8 border-b bg-panel px-3 text-left whitespace-nowrap text-muted";
const CELL = "h-10 border-b px-3";
const EMPTY = "–";

export function DocumentTable({ items, stale, ...actions }: { items: DocumentListItem[]; stale: boolean } & RowActions) {
  const t = useTranslations("inbox");
  const locale = useLocale();
  return (
    <div aria-busy={stale || undefined} className={cn("min-h-0 bg-panel", stale && "opacity-60")}>
      <table className="w-full border-separate border-spacing-0 max-sm:hidden">
        <caption className="sr-only">{t("title")}</caption>
        <thead>
          <tr>
            <th scope="col" className={cn(HEAD, "pl-4")}>{t("columns.document")}</th>
            <th scope="col" className={cn(HEAD, "max-lg:hidden")}>{t("columns.vendor")}</th>
            <th scope="col" className={cn(HEAD, "max-lg:hidden")}>{t("columns.date")}</th>
            <th scope="col" className={cn(HEAD, "text-right")}>{t("columns.total")}</th>
            <th scope="col" className={HEAD}>{t("columns.flags")}</th>
            <th scope="col" className={HEAD}>{t("columns.status")}</th>
            <th scope="col" className={cn(HEAD, "w-12")}>
              <span className="sr-only">{t("columns.actions")}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.id} className="hover:bg-desk">
              <th scope="row" className={cn(CELL, "max-w-80 pl-4 text-left font-normal max-lg:w-full max-lg:max-w-0")}>
                <DocumentLink item={item} />
              </th>
              <td className={cn(CELL, "max-w-60 truncate max-lg:hidden")} title={item.vendor ?? undefined}>{item.vendor ?? <Empty />}</td>
              <td className={cn(CELL, "type-value whitespace-nowrap max-lg:hidden")}>{item.issueDate ? formatDate(item.issueDate, locale) : <Empty />}</td>
              <td className={cn(CELL, "type-value text-right whitespace-nowrap")}>{item.total === null ? <Empty /> : formatMoney(item.total, item.currency)}</td>
              <td className={CELL}><FlagCounts counts={item.flagCounts} /></td>
              <td className={CELL}><StatusLabel status={item.status} /></td>
              <td className={cn(CELL, "px-1")}><RowMenu item={item} {...actions} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="sm:hidden">
        {items.map((item) => (
          <li key={item.id} className="flex items-center gap-1 border-b py-1.5 pl-4">
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-3">
                <DocumentLink item={item} />
                <span className="type-value whitespace-nowrap">{item.total === null ? null : formatMoney(item.total, item.currency)}</span>
              </div>
              <div className="type-label mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                <StatusLabel status={item.status} />
                <FlagCounts counts={item.flagCounts} />
              </div>
            </div>
            <RowMenu item={item} {...actions} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function Empty() {
  const t = useTranslations("inbox");
  return (
    <span className="text-muted">
      <span aria-hidden>{EMPTY}</span>
      <span className="sr-only">{t("noValue")}</span>
    </span>
  );
}

function DocumentLink({ item }: { item: DocumentListItem }) {
  const t = useTranslations("inbox");
  return (
    <span className="flex min-w-0 items-baseline gap-2">
      <Link href={`/documents/${item.id}`} title={item.originalFilename} className="truncate font-[520] hover:underline pointer-coarse:py-3">
        {item.originalFilename}
      </Link>
      {item.source === "SAMPLE" ? <span className="type-label shrink-0 text-muted">{t("sample")}</span> : null}
    </span>
  );
}

function RowMenu({ item, onRetry, onDelete }: { item: DocumentListItem } & RowActions) {
  const t = useTranslations("inbox");
  return (
    <Menu
      trigger={
        <button type="button" aria-label={t("rowActions", { name: item.originalFilename })} className="inline-flex size-8 items-center justify-center rounded-control text-muted hover:text-ink data-[state=open]:text-ink pointer-coarse:size-11">
          <Ellipsis aria-hidden size={16} strokeWidth={1.75} />
        </button>
      }
    >
      <MenuItem asChild>
        <Link href={`/documents/${item.id}`}>{t("open")}</Link>
      </MenuItem>
      {item.status === "FAILED" ? (
        <MenuItem onSelect={() => onRetry(item)}>
          <RotateCw aria-hidden size={16} strokeWidth={1.75} />
          {t(item.source === "SAMPLE" ? "retrySample" : "retryUpload")}
        </MenuItem>
      ) : null}
      <MenuItem danger onSelect={() => onDelete(item)}>
        <Trash2 aria-hidden size={16} strokeWidth={1.75} />
        {t("delete")}
      </MenuItem>
    </Menu>
  );
}

export function DocumentTableSkeleton() {
  const t = useTranslations("inbox");
  return (
    <div role="status" className="bg-panel">
      <span className="sr-only">{t("loading")}</span>
      <div className="h-8 border-b max-sm:hidden" />
      {[56, 40, 64, 48, 52].map((width) => (
        <div key={width} className="flex h-10 items-center gap-6 border-b px-4 max-sm:h-14">
          <Skeleton className="h-3.5 flex-1 basis-0" />
          <Skeleton className="h-3.5 w-24 max-lg:hidden" />
          <Skeleton className="h-3.5 w-20" />
          <Skeleton className="h-3.5 w-24" />
        </div>
      ))}
    </div>
  );
}
