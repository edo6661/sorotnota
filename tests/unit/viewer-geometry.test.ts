import { describe, expect, it } from "vitest";
import { clampScale, fitScale, mergeWords, revealOffset, rotateBox, turnedSize, unrotatePoint, wordAt, type Rotation } from "@/features/review/viewer/geometry";

const box = { x: 1000, y: 2000, w: 3000, h: 500 };

describe("rotation", () => {
  it("moves the top left corner to the right place", () => {
    // a mark near the top left is near the top right after a quarter turn clockwise
    expect(rotateBox(box, 90)).toEqual({ x: 7500, y: 1000, w: 500, h: 3000 });
    expect(rotateBox(box, 180)).toEqual({ x: 6000, y: 7500, w: 3000, h: 500 });
    expect(rotateBox(box, 270)).toEqual({ x: 2000, y: 6000, w: 500, h: 3000 });
  });

  it.each([0, 90, 180, 270] as Rotation[])("finds the page point again at %d degrees", (rotation) => {
    const { x, y, w, h } = rotateBox(box, rotation);
    const point = unrotatePoint({ x: x + w / 2, y: y + h / 2 }, rotation);
    expect(point).toEqual({ x: 2500, y: 2250 });
  });

  it("swaps the sides for quarter turns only", () => {
    expect(turnedSize({ width: 600, height: 800 }, 90)).toEqual({ width: 800, height: 600 });
    expect(turnedSize({ width: 600, height: 800 }, 180)).toEqual({ width: 600, height: 800 });
  });
});

describe("mergeWords", () => {
  it("joins neighbours on a line and keeps lines and columns apart", () => {
    const marks = mergeWords([{ x: 1000, y: 1000, w: 500, h: 200 }, { x: 1600, y: 1010, w: 500, h: 200 }, { x: 8000, y: 1000, w: 500, h: 200 }, { x: 1000, y: 1300, w: 500, h: 200 }], 0.7);
    expect(marks).toEqual([{ x: 1000, y: 1000, w: 1100, h: 210 }, { x: 8000, y: 1000, w: 500, h: 200 }, { x: 1000, y: 1300, w: 500, h: 200 }]);
  });
});

describe("mergeWords on uneven print", () => {
  it("joins three words when the middle one sits lowest", () => {
    const words = [{ x: 1000, y: 1000, w: 500, h: 200 }, { x: 1600, y: 1012, w: 500, h: 200 }, { x: 2200, y: 1004, w: 500, h: 200 }];
    expect(mergeWords(words, 0.7)).toEqual([{ x: 1000, y: 1000, w: 1700, h: 212 }]);
  });
});

describe("wordAt", () => {
  const words = [{ id: 0, text: "wide", x: 0, y: 0, w: 5000, h: 1000 }, { id: 1, text: "small", x: 100, y: 100, w: 300, h: 200 }];
  it("prefers the smallest word and allows a small margin", () => {
    expect(wordAt(words, { x: 200, y: 200 })?.id).toBe(1);
    expect(wordAt(words, { x: 3000, y: 500 })?.id).toBe(0);
    expect(wordAt(words, { x: 5020, y: 500 })?.id).toBe(0);
    expect(wordAt(words, { x: 9000, y: 9000 })).toBeNull();
  });
});

describe("scrolling and zoom", () => {
  it("scrolls only when the source is out of view, and only as far as needed", () => {
    expect(revealOffset(100, 500, 200, 300)).toBe(100);
    expect(revealOffset(0, 500, 700, 750)).toBe(282);
    expect(revealOffset(900, 500, 400, 450)).toBe(368);
    expect(revealOffset(0, 500, 10, 40)).toBe(0);
    expect(revealOffset(0, 200, 300, 900)).toBe(268);
  });

  it("fits a page into the view and stays within limits", () => {
    expect(fitScale({ width: 600, height: 800 }, { width: 700, height: 1032 })).toBeCloseTo(668 / 600);
    expect(fitScale({ width: 300, height: 1500 }, { width: 1000, height: 532 })).toBeCloseTo(400 / 300);
    expect(fitScale({ width: 600, height: 800 }, { width: 0, height: 0 })).toBe(1);
    expect(clampScale(100, { width: 600, height: 800 })).toBe(10);
    expect(clampScale(0.01, { width: 600, height: 800 })).toBe(0.25);
  });
});
