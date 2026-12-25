"use client";

import { TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { SourceNote } from "@/features/review/components/source-note";
import type { Box } from "@/features/review/viewer/geometry";
import { cn } from "@/lib/cn";
import { PageImage } from "./page-image";

export type DemoField = { key: string; label: string; value: string; marks: Box[]; warning?: string };

// a working piece of the review: the chosen value and its words on the document share one color
export function SourceDemo({ image, alt, aspect, fields }: { image: string; alt: string; aspect: number; fields: DemoField[] }) {
  const t = useTranslations();
  const [active, setActive] = useState(fields[0]!);
  return (
    <figure className="rounded-panel border bg-panel">
      <div className="grid sm:grid-cols-[minmax(0,1fr)_15rem]">
        <div className="border-b bg-well p-4 sm:border-r sm:border-b-0">
          <PageImage src={image} alt={alt} aspect={aspect} marks={active.marks} markKey={active.key} eager />
        </div>
        <div className="flex flex-col gap-3 p-4">
          {fields.map((field) => {
            const chosen = field.key === active.key;
            return (
              <button key={field.key} type="button" aria-pressed={chosen} onFocus={() => setActive(field)} onClick={() => setActive(field)} className="rounded-control text-left">
                <span className="flex items-center justify-between gap-2">
                  <span className="type-label">{field.label}</span>
                  <SourceNote state="found" />
                </span>
                <span className={cn("type-value mt-1 flex h-8 items-center rounded-control border px-2 pointer-coarse:h-11", field.warning ? "border-warn" : "border-control", chosen ? "bg-source text-source-ink" : "bg-panel hover:border-ink")}>{field.value}</span>
                {field.warning ? (
                  <span className="type-label mt-1 flex gap-1.5 text-warn">
                    <TriangleAlert aria-hidden size={14} strokeWidth={1.75} className="mt-0.5 shrink-0" />
                    <span>
                      <span className="font-[620]">{t("flag.level.WARNING")}</span> {field.warning}
                    </span>
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>
      <figcaption className="flex flex-wrap justify-between gap-x-4 border-t px-4 py-2 text-muted">
        <span>{t("viewer.sourceFor", { field: active.label, page: 1 })}</span>
        <span>{t("landing.sampleDocument")}</span>
      </figcaption>
    </figure>
  );
}
