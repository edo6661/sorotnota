import { createRequire } from "node:module";
import path from "node:path";
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import type { RawPage, RawWord } from "./types";

// approximate shares of the font size above and below the baseline
const ASCENT = 0.8;
const DESCENT = 0.22;
// a gap smaller than this share of the font size does not separate two words
const JOIN_GAP = 0.12;
const MIN_WORDS = 5;

type Matrix = [number, number, number, number, number, number];
type Line = { x: number; y: number; dx: number; dy: number; size: number };
type Open = { text: string; start: Line; end: number };

const multiply = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];

export async function openPdf(bytes: Uint8Array): Promise<{ pdf: PDFDocumentProxy; close: () => Promise<void> }> {
  const { getDocument, VerbosityLevel } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  // scans often use JPEG 2000 or JBIG2, and some files expect the reader to bring the standard fonts
  const assets = path.dirname(createRequire(import.meta.url).resolve("pdfjs-dist/package.json"));
  const folder = (name: string) => `${path.join(assets, name)}/`;
  const task = getDocument({ data: bytes.slice(), verbosity: VerbosityLevel.ERRORS, wasmUrl: folder("wasm"), standardFontDataUrl: folder("standard_fonts"), cMapUrl: folder("cmaps"), cMapPacked: true });
  return { pdf: await task.promise, close: () => task.destroy() };
}

// the box around a stretch of text, also when the page or the text is rotated
function boxOf(line: Line, from: number, to: number) {
  const up = { x: line.dy, y: -line.dx };
  const corners = [from, to].flatMap((along) =>
    [ASCENT, -DESCENT].map((rise) => ({ x: line.x + line.dx * along + up.x * rise * line.size, y: line.y + line.dy * along + up.y * rise * line.size })),
  );
  const xs = corners.map((corner) => corner.x);
  const ys = corners.map((corner) => corner.y);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

export async function readTextLayer(page: PDFPageProxy): Promise<RawPage> {
  // scale 1 already includes the rotation stored in the file
  const viewport = page.getViewport({ scale: 1 });
  const { items } = await page.getTextContent();
  const words: RawWord[] = [];
  let open: Open | null = null;
  const flush = () => {
    if (open) words.push({ text: open.text, box: boxOf(open.start, 0, open.end) });
    open = null;
  };

  for (const item of items) {
    if (!("str" in item)) continue;
    const [a, b, c, d, x, y] = multiply(viewport.transform as Matrix, item.transform as Matrix);
    const scale = Math.hypot(a, b) || 1;
    const line: Line = { x, y, dx: a / scale, dy: b / scale, size: Math.hypot(c, d) || scale };
    const perCharacter = item.str.length > 0 ? item.width / item.str.length : 0;

    for (const match of item.str.matchAll(/\S+/g)) {
      const from = match.index * perCharacter;
      const to = from + match[0].length * perCharacter;
      const previous = open as Open | null;
      // some generators split one printed word into several pieces
      if (previous && match.index === 0) {
        const along = (x - previous.start.x) * previous.start.dx + (y - previous.start.y) * previous.start.dy;
        const across = Math.abs((x - previous.start.x) * -previous.start.dy + (y - previous.start.y) * previous.start.dx);
        const gap = along - previous.end;
        if (Math.abs(gap) < JOIN_GAP * line.size && across < 0.2 * line.size && line.dx * previous.start.dx + line.dy * previous.start.dy > 0.99) {
          previous.text += match[0];
          previous.end = along + to;
          continue;
        }
      }
      flush();
      open = { text: match[0], start: { ...line, x: x + line.dx * from, y: y + line.dy * from }, end: to - from };
    }
    if (/\s$/.test(item.str) || item.hasEOL) flush();
  }
  flush();
  return { width: viewport.width, height: viewport.height, words };
}

// a scan has no text layer, and a broken font map gives private or replacement characters
export function isUsableText(words: RawWord[]): boolean {
  if (words.length < MIN_WORDS) return false;
  const text = words.map((word) => word.text).join("");
  const broken = text.match(/[\p{Co}\p{Cn}\p{Cc}\ufffd]/gu)?.length ?? 0;
  return broken / text.length < 0.1;
}
