import type { Word } from "@/shared/extraction";
import type { RawPage, WordPage } from "./types";

const SCALE = 10_000;
const CONTROL = /[\p{Cc}\p{Cf}\p{Co}\p{Cn}\p{Cs}\ufffd]/gu;

const clamp = (value: number) => Math.min(SCALE, Math.max(0, Math.round(value)));

// ids run across the whole document; coordinates become relative to the displayed page
export function normalizePages(pages: RawPage[]): WordPage[] {
  let nextId = 0;
  return pages.map(({ width, height, words }, index) => ({
    pageNumber: index + 1,
    width,
    height,
    words: words.flatMap(({ text, box }): Word[] => {
      const cleaned = text.replace(CONTROL, "").trim();
      const x = clamp((box.x0 / width) * SCALE);
      const y = clamp((box.y0 / height) * SCALE);
      const right = clamp((box.x1 / width) * SCALE);
      const bottom = clamp((box.y1 / height) * SCALE);
      // text outside the visible page cannot be shown as a source
      if (!cleaned || right <= x || bottom <= y) return [];
      return [{ id: nextId++, text: cleaned, x, y, w: right - x, h: bottom - y }];
    }),
  }));
}
