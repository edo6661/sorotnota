"use client";

import { Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { memo, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { MAX_LINE_ITEMS, type DocumentDetail, type LineItem } from "@/shared/documents";
import type { ExtractionResult } from "@/shared/extraction";
import { formatMoney } from "@/shared/money";
import type { Flag } from "@/shared/validation";
import type { Currency } from "@/shared/vocabulary";
import { LINE_ORDER } from "../fields";
import { focusField, useReview } from "../review-context";
import { useValueText } from "../use-value-text";
import { FieldMessage } from "./field-message";
import { ValueInput } from "./value-input";

type Props = { document: DocumentDetail; flags: Flag[]; textOf: (flag: Flag) => string; deleted: { line: LineItem; index: number } | null };
const COLUMNS = "max-sm:grid max-sm:grid-cols-[3.5rem_1fr_1fr_2.75rem] max-sm:gap-x-1 max-sm:py-2";

export function LineTable({ document, flags, textOf, deleted }: Props) {
  const t = useTranslations("lines");
  const field = useTranslations("field");
  const { session } = useReview();
  const { lineItems, fields } = document;
  const full = lineItems.length >= MAX_LINE_ITEMS;
  const byLine = new Map<string, Flag[]>();
  for (const flag of flags) {
    const id = flag.path?.split(".")[1];
    if (id) byLine.set(id, [...(byLine.get(id) ?? []), flag]);
  }

  return (
    <section aria-labelledby="lines-title" className="border-t py-3">
      <a
        href="#field-subtotal"
        onClick={(event) => {
          event.preventDefault();
          focusField("subtotal");
        }}
        className="sr-only focus:not-sr-only focus:mx-4 focus:inline-block focus:underline"
      >
        {t("skip")}
      </a>
      <h2 id="lines-title" className="type-title mb-1 px-4">
        {fields.currency ? t("titleWithCurrency", { currency: fields.currency }) : t("title")}
      </h2>
      {lineItems.length > 0 ? (
        // explicit roles, because the narrow layout changes how the rows are displayed
        <table role="table" className="w-full table-fixed max-sm:block">
          <caption className="sr-only">{t("title")}</caption>
          <thead role="rowgroup" className="max-sm:sr-only">
            <tr role="row" className="type-label text-muted">
              <th role="columnheader" scope="col" className="py-1 pl-4 text-left font-normal">
                {field("description")}
              </th>
              <th role="columnheader" scope="col" className="w-16 px-2 py-1 text-right font-normal">
                {t("quantity")}
              </th>
              <th role="columnheader" scope="col" className="w-28 px-2 py-1 text-right font-normal">
                {field("unitPrice")}
              </th>
              <th role="columnheader" scope="col" className="w-28 px-2 py-1 text-right font-normal">
                {field("lineTotal")}
              </th>
              <th role="columnheader" scope="col" className="w-11">
                <span className="sr-only">{t("actions")}</span>
              </th>
            </tr>
          </thead>
          {lineItems.map((line, index) => (
            <Line key={line.id} line={line} index={index} currency={fields.currency} original={line.extractionIndex === null ? undefined : document.original?.lineItems[line.extractionIndex]} flags={byLine.get(line.id)} textOf={textOf} />
          ))}
        </table>
      ) : (
        <p className="px-4 py-1 text-muted">{t("none")}</p>
      )}
      {deleted ? (
        <p className="flex items-center gap-2 bg-desk px-4 py-1.5">
          <span role="status">{t("deleted")}</span>
          <button
            type="button"
            className="font-[520] underline underline-offset-3 pointer-coarse:min-h-11"
            onClick={() => {
              const id = session.undoDelete();
              if (id) requestAnimationFrame(() => focusField(`lineItems.${id}.description`));
            }}
          >
            {t("undo")}
          </button>
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3 px-4 pt-2">
        <Button
          disabled={full}
          onClick={() => {
            const id = session.addLine();
            // the new row exists after the next render
            requestAnimationFrame(() => focusField(`lineItems.${id}.description`));
          }}
        >
          <Plus aria-hidden size={16} strokeWidth={1.75} />
          {t("add")}
        </Button>
        {full ? <p className="text-muted">{t("full", { max: MAX_LINE_ITEMS })}</p> : null}
      </div>
    </section>
  );
}

type LineProps = { line: LineItem; index: number; currency: Currency | null; original: ExtractionResult["lineItems"][number] | undefined; flags: Flag[] | undefined; textOf: (flag: Flag) => string };

const Line = memo(
  function Line({ line, index, currency, original, flags = [], textOf }: LineProps) {
    const t = useTranslations("lines");
    const field = useTranslations("field");
    const { session, showSource } = useReview();
    const valueText = useValueText(currency);
    const activeKey = useSyncExternalStore(session.subscribe, () => LINE_ORDER.find((key) => session.getActive() === `lineItems.${line.id}.${key}`), () => undefined);
    const read = activeKey ? original?.[activeKey] : undefined;
    const changed = activeKey !== undefined && read !== undefined && read.value !== null && line.sources[activeKey]?.origin === "USER" && read.value !== line[activeKey];
    const activeSource = activeKey !== undefined && (line.sources[activeKey]?.wordIds.length ?? 0) > 0;

    return (
      // one group per line, so its messages belong to it
      <tbody role="rowgroup" className="max-sm:block max-sm:border-b max-sm:px-4">
        <tr role="row" className={COLUMNS}>
          {LINE_ORDER.map((key) => {
            const path = `lineItems.${line.id}.${key}`;
            const value = line[key];
            const own = flags.filter((flag) => flag.path === path);
            return (
              <td key={key} role="cell" className={cn("py-px align-top", key === "description" ? "pl-2 max-sm:col-span-full max-sm:pl-0" : "pl-1 max-sm:pl-0")}>
                <ValueInput
                  cell
                  path={path}
                  value={value}
                  shown={typeof value === "number" ? formatMoney(value, currency).replace(/^(-?)(?:Rp |\$)/, "$1") : (value ?? "")}
                  level={own.length > 0 ? "WARNING" : null}
                  hasSource={(line.sources[key]?.wordIds.length ?? 0) > 0}
                  hasMessage={own.length > 0}
                  label={field("inLine", { field: field(key), line: index + 1 })}
                />
              </td>
            );
          })}
          <td role="cell" className="text-center align-top">
            <button type="button" aria-label={t("delete", { line: index + 1 })} onClick={() => removeLine(session, line.id)} className="inline-flex size-8 items-center justify-center rounded-control text-muted hover:text-stop pointer-coarse:size-11">
              <Trash2 aria-hidden size={16} strokeWidth={1.75} />
            </button>
          </td>
        </tr>
        <tr role="row" className="max-sm:block">
          <td role="cell" colSpan={5} className="px-4 max-sm:block max-sm:px-0">
            {LINE_ORDER.map((key) => {
              const path = `lineItems.${line.id}.${key}`;
              return <FieldMessage key={key} path={path} flags={flags.filter((flag) => flag.path === path)} textOf={(flag) => t("cellMessage", { field: field(key), message: textOf(flag) })} />;
            })}
            {changed && activeKey ? (
              <p className="type-label my-1 flex flex-wrap items-center gap-x-2 text-muted">
                {field("aiRead", { value: valueText(`lineItems.${line.id}.${activeKey}`, read!.value) })}
                <button
                  type="button"
                  // keeps the focus in the cell, which keeps this row open
                  onPointerDown={(event) => event.preventDefault()}
                  onClick={() => session.set(`lineItems.${line.id}.${activeKey}`, { value: read!.value, wordIds: read!.wordIds })}
                  className="text-ink underline underline-offset-3 pointer-coarse:min-h-11"
                >
                  {field("restore")}
                </button>
              </p>
            ) : null}
            {activeSource ? (
              <button type="button" onClick={() => showSource(`lineItems.${line.id}.${activeKey}`)} className="type-label inline-flex min-h-11 items-center underline underline-offset-3 lg:hidden">
                {field("showSourceOf", { field: field(activeKey!) })}
              </button>
            ) : null}
          </td>
        </tr>
      </tbody>
    );
  },
  // `textOf` depends on the whole document, so it only matters to a line that has flags
  (before, after) => before.line === after.line && before.index === after.index && before.currency === after.currency && !before.flags && !after.flags,
);

function removeLine(session: ReturnType<typeof useReview>["session"], id: string) {
  const lines = session.getSnapshot().document.lineItems;
  const index = lines.findIndex((line) => line.id === id);
  const neighbour = lines[index + 1] ?? lines[index - 1];
  session.deleteLine(id);
  // the focus must not fall back to the top of the page
  requestAnimationFrame(() => focusField(neighbour ? `lineItems.${neighbour.id}.description` : "subtotal"));
}
