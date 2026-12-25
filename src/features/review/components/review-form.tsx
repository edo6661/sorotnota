"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import type { Snapshot } from "../session";
import { LevelIcon, useFlagText } from "./field-message";
import { HeaderField } from "./header-field";
import { LineTable } from "./line-table";
import { ReadOnlyValues } from "./read-only-values";

type Props = { snapshot: Snapshot; active: string | null; onActivate: (path: string) => void; onShowSource: (path: string) => void; actions: ReactNode };

// tall screens keep amounts and actions in view; on low screens only the actions stay
export function ReviewForm({ snapshot, active, onActivate, onShowSource, actions }: Props) {
  const t = useTranslations("review");
  const flag = useTranslations("flag");
  const { document, flags, deleted } = snapshot;
  const textOf = useFlagText(document);
  const shared = { document, flags, textOf };
  const duplicate = flags.find((item) => item.code === "POSSIBLE_DUPLICATE");

  if (document.status !== "NEEDS_REVIEW") {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 overflow-y-auto">
          <ReadOnlyValues document={document} active={active} onActivate={onActivate} onShowSource={onShowSource} />
        </div>
        {actions}
      </div>
    );
  }
  return (
    <form aria-label={t("form")} noValidate onSubmit={(event) => event.preventDefault()} className="flex min-h-0 flex-1 flex-col [@media(height<700px)]:block [@media(height<700px)]:overflow-y-auto">
      <div className="min-h-0 flex-1 overflow-y-auto [@media(height<700px)]:overflow-visible">
        {duplicate && document.duplicateOf ? (
          <p className="flex gap-1.5 bg-warn-tint px-4 py-2 text-warn">
            <LevelIcon level="WARNING" />
            <span className="min-w-0 wrap-anywhere">
              {textOf(duplicate)}{" "}
              <Link href={`/documents/${document.duplicateOf.id}`} className="underline underline-offset-3">
                {flag("openDuplicate")}
              </Link>
            </span>
          </p>
        ) : null}
        <div className="grid grid-cols-2 gap-x-4 gap-y-3 px-4 py-3 max-sm:grid-cols-1">
          <HeaderField name="vendor" {...shared} className="sm:col-span-2" />
          <HeaderField name="documentNumber" {...shared} />
          <HeaderField name="issueDate" {...shared} />
          <HeaderField name="currency" {...shared} />
          <HeaderField name="dueDate" {...shared} />
        </div>
        <LineTable {...shared} deleted={deleted} />
      </div>
      <div className="grid max-h-[45%] shrink-0 grid-cols-2 gap-x-4 gap-y-2 overflow-y-auto border-t px-4 py-3 [@media(height<700px)]:max-h-none">
        <HeaderField name="subtotal" {...shared} />
        <HeaderField name="discount" {...shared} />
        <HeaderField name="tax" {...shared} />
        <HeaderField name="serviceCharge" {...shared} />
        <HeaderField name="taxIncluded" {...shared} />
        <HeaderField name="total" {...shared} />
      </div>
      <div className="shrink-0 [@media(height<700px)]:sticky [@media(height<700px)]:bottom-0">{actions}</div>
    </form>
  );
}
