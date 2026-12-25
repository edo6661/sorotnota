import type { Word } from "@/shared/extraction";

// boxes use 0 to 10000 on both axes, relative to the page before the user's rotation
const UNIT = 10_000;

export type Box = { x: number; y: number; w: number; h: number };
export type Point = { x: number; y: number };
export type Rotation = 0 | 90 | 180 | 270;

export const nextRotation = (rotation: Rotation): Rotation => ((rotation + 90) % 360) as Rotation;

// where a box lands after turning the page clockwise
export function rotateBox({ x, y, w, h }: Box, rotation: Rotation): Box {
  if (rotation === 90) return { x: UNIT - y - h, y: x, w: h, h: w };
  if (rotation === 180) return { x: UNIT - x - w, y: UNIT - y - h, w, h };
  if (rotation === 270) return { x: y, y: UNIT - x - w, w: h, h: w };
  return { x, y, w, h };
}

// the page position under a point on the turned page
export function unrotatePoint({ x, y }: Point, rotation: Rotation): Point {
  if (rotation === 90) return { x: y, y: UNIT - x };
  if (rotation === 180) return { x: UNIT - x, y: UNIT - y };
  if (rotation === 270) return { x: UNIT - y, y: x };
  return { x, y };
}

// neighbouring words of one line become one mark; left to right, so a slightly lower word still joins both neighbours; `aspect` is page width / height
export function mergeWords(words: Box[], aspect: number): Box[] {
  const marks: Box[] = [];
  for (const { x, y, w, h } of [...words].sort((a, b) => a.x - b.x)) {
    const near = marks.find((mark) => {
      const overlap = Math.min(mark.y + mark.h, y + h) - Math.max(mark.y, y);
      const gap = Math.max(x - (mark.x + mark.w), mark.x - (x + w));
      return overlap > 0.5 * Math.min(mark.h, h) && gap * aspect < 1.5 * Math.max(mark.h, h);
    });
    if (!near) {
      marks.push({ x, y, w, h });
      continue;
    }
    const right = Math.max(near.x + near.w, x + w);
    const bottom = Math.max(near.y + near.h, y + h);
    near.x = Math.min(near.x, x);
    near.y = Math.min(near.y, y);
    near.w = right - near.x;
    near.h = bottom - near.y;
  }
  return marks.sort((a, b) => a.y - b.y || a.x - b.x);
}

export function boundsOf(boxes: Box[]): Box | null {
  if (boxes.length === 0) return null;
  const x = Math.min(...boxes.map((box) => box.x));
  const y = Math.min(...boxes.map((box) => box.y));
  return { x, y, w: Math.max(...boxes.map((box) => box.x + box.w)) - x, h: Math.max(...boxes.map((box) => box.y + box.h)) - y };
}

// the smallest word under the point; a small margin helps with thin print
export function wordAt(words: Word[], point: Point, margin = 25): Word | null {
  let best: Word | null = null;
  for (const word of words) {
    const inside = point.x >= word.x - margin && point.x <= word.x + word.w + margin && point.y >= word.y - margin && point.y <= word.y + word.h + margin;
    if (inside && (!best || word.w * word.h < best.w * best.h)) best = word;
  }
  return best;
}

// scrolls one axis just enough to show the range, or its start when it does not fit
export function revealOffset(scroll: number, view: number, start: number, end: number, margin = 32): number {
  if (end - start + 2 * margin > view) return Math.max(0, start - margin);
  if (start - margin < scroll) return Math.max(0, start - margin);
  if (end + margin > scroll + view) return end + margin - view;
  return scroll;
}

export type Size = { width: number; height: number };

export const turnedSize = ({ width, height }: Size, rotation: Rotation): Size => (rotation % 180 === 0 ? { width, height } : { width: height, height: width });

const PADDING = 32;

// an A4 page is almost fully visible, a long receipt keeps a readable width
export function fitScale(page: Size, view: Size): number {
  if (view.width <= PADDING || view.height <= PADDING) return 1;
  const width = Math.min(view.width - PADDING, Math.max((view.height - PADDING) * 0.8, 320));
  return width / page.width;
}

export const STEP = 1.25;

export function clampScale(scale: number, page: Size): number {
  const longest = Math.max(page.width, page.height);
  return Math.min(8_000 / longest, Math.max(200 / longest, scale));
}
