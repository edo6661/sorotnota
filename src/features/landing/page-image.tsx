import Image from "next/image";
import type { Box } from "@/features/review/viewer/geometry";

export type Crop = { x: number; y: number; w: number; h: number };
const WHOLE: Crop = { x: 0, y: 0, w: 1, h: 1 };
const percent = (value: number) => `${value * 100}%`;

// a part of a document page with highlighted words; `crop` is a share of the page, `aspect` its width / height
export function PageImage({ src, alt, aspect, marks, markKey, crop = WHOLE, eager = false }: { src: string; alt: string; aspect: number; marks: Box[]; markKey: string; crop?: Crop; eager?: boolean }) {
  return (
    <div className="relative w-full overflow-hidden bg-paper" style={{ aspectRatio: (crop.w * aspect) / crop.h }}>
      <div className="absolute" style={{ width: percent(1 / crop.w), height: percent(1 / crop.h), left: percent(-crop.x / crop.w), top: percent(-crop.y / crop.h) }}>
        <Image src={src} alt={alt} fill unoptimized loading={eager ? "eager" : "lazy"} />
        {marks.map((mark) => (
          <span key={`${markKey}-${mark.x}-${mark.y}`} aria-hidden data-source-mark className="pointer-events-none absolute" style={{ left: percent(mark.x / 10_000), top: percent(mark.y / 10_000), width: percent(mark.w / 10_000), height: percent(mark.h / 10_000) }}>
            <span className="source-stroke absolute -inset-0.5 bg-source mix-blend-multiply" />
            <span className="source-stroke absolute -inset-0.5 outline-2 outline-source-edge ring-3 ring-paper" />
          </span>
        ))}
      </div>
    </div>
  );
}
