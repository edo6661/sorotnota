import Image from "next/image";
import { useTranslations } from "next-intl";
import { OpenSampleButton } from "@/features/samples/open-sample-button";
import type { Currency, DocumentType } from "@/shared/vocabulary";

export type GallerySample = { key: string; documentType: DocumentType; currency: Currency; width: number; height: number };

export function SampleGallery({ samples }: { samples: GallerySample[] }) {
  const t = useTranslations();
  return (
    <ul className="mt-6 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-3">
      {samples.map(({ key, documentType, currency, width, height }) => (
        <li key={key} className="flex gap-4 sm:flex-col sm:justify-end">
          <Image
            src={`/samples/${key}.webp`}
            alt=""
            width={width}
            height={height}
            unoptimized
            className="h-auto w-28 shrink-0 self-start border bg-paper sm:h-72 sm:w-auto sm:max-w-full"
          />
          <div className="min-w-0">
            <h3 className="type-title">{t(`samples.${key as "dinner-receipt"}.title`)}</h3>
            <p className="text-muted">{t("samples.kind", { type: t(`samples.type.${documentType}`), currency })}</p>
            <p id={`sample-${key}`} className="mt-1 max-w-[40ch]">{t(`samples.${key as "dinner-receipt"}.detail`)}</p>
            <div className="mt-3 flex flex-wrap items-start gap-x-4 gap-y-2">
              <OpenSampleButton sampleKey={key} label={t("samples.open")} describedBy={`sample-${key}`} />
              <a href={`/api/v1/samples/${key}/file`} download aria-describedby={`sample-${key}`} className="inline-flex h-8.5 items-center underline pointer-coarse:h-11">
                {t("samples.download")}
              </a>
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
