import { TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { SourceNote } from "@/features/review/components/source-note";
import { cn } from "@/lib/cn";
import { formatMoney } from "@/shared/money";
import type { HeaderFieldKey } from "@/shared/extraction";
import type { HeaderValues } from "@/shared/validation";
import type { Box } from "@/features/review/viewer/geometry";
import { PageImage } from "./page-image";

export type StoryData = { values: HeaderValues; corrected: HeaderValues; marksOf: (key: HeaderFieldKey) => Box[]; csv: string[][]; aspect: number; image: string };

const COLUMNS = ["vendor", "issue_date", "currency", "description", "line_total", "tax", "total"];
// what a phone can show without scrolling sideways, with the corrected total in view
const NARROW = new Set(["description", "line_total", "total"]);

function Value({ label, note, children, warn = false }: { label: string; note: ReactNode; children: ReactNode; warn?: boolean }) {
  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <span className="type-label">{label}</span>
        {note}
      </div>
      <p className={cn("type-value mt-1 flex h-8 items-center justify-end rounded-control border px-2", warn ? "border-warn" : "border-control")}>{children}</p>
    </div>
  );
}

// one receipt on its way from the flag to the file, drawn as one figure
export function Story({ story, warning }: { story: StoryData; warning: string }) {
  const t = useTranslations();
  const { values, corrected, csv, marksOf, aspect, image } = story;
  const total = (minor: number | null) => formatMoney(minor ?? 0, values.currency);
  const [head = [], ...rows] = csv;
  const picked = COLUMNS.map((name) => ({ index: head.indexOf(name), narrow: NARROW.has(name) ? null : "max-sm:hidden" }));
  const amounts = marksOf("total")[0]!;
  // from the subtotal down to the total, across the whole receipt
  const top = marksOf("subtotal")[0]!.y / 10_000 - 0.02;
  const crop = { x: 0, w: 1, y: top, h: (amounts.y + amounts.h) / 10_000 + 0.03 - top };
  return (
    <figure className="mt-6 border-y bg-panel">
      <ol className="grid divide-y lg:grid-cols-3 lg:divide-x lg:divide-y-0">
        <li className="p-4 sm:p-6">
          <PageImage src={image} alt={t("landing.story.imageAlt")} aspect={aspect} crop={crop} marks={marksOf("total")} markKey="story" />
          <p className="type-prose mt-4">{t("landing.story.printed")}</p>
        </li>
        <li className="p-4 sm:p-6">
          <Value label={t("field.total")} note={<SourceNote state="found" />} warn>
            {total(values.total)}
          </Value>
          <p className="type-label mt-1 flex gap-1.5 text-warn">
            <TriangleAlert aria-hidden size={14} strokeWidth={1.75} className="mt-0.5 shrink-0" />
            <span>
              <span className="font-[620]">{t("flag.level.WARNING")}</span> {warning}
            </span>
          </p>
          <p className="type-prose mt-4">{t("landing.story.flagged")}</p>
        </li>
        <li className="p-4 sm:p-6">
          <Value label={t("field.total")} note={<SourceNote state="edited" />}>
            {total(corrected.total)}
          </Value>
          <p className="type-label mt-1 text-muted">{t("field.aiRead", { value: total(values.total) })}</p>
          <p className="type-prose mt-4">{t("landing.story.corrected")}</p>
        </li>
      </ol>
      <div className="border-t p-4 sm:p-6">
        <div role="region" aria-label={t("landing.story.csvLabel")} tabIndex={0} className="overflow-x-auto">
          <table className="type-value w-full border-collapse whitespace-nowrap">
            <thead>
              <tr>
                {picked.map(({ index, narrow }) => (
                  <th key={index} scope="col" className={cn("type-label border-b px-2 py-1.5 text-left text-muted", narrow)}>{head[index]}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, line) => (
                <tr key={line}>
                  {picked.map(({ index, narrow }) => (
                    <td key={index} className={cn("border-b px-2 py-1.5", narrow)}>{row[index]}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="type-prose mt-4">{t("landing.story.exported")}</p>
      </div>
    </figure>
  );
}
