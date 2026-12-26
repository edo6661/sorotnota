import sharp from "sharp";
import { afterAll, describe, expect, it } from "vitest";
import type { Word } from "@/shared/extraction";
import { takePicture } from "@/worker/words/image";
import { normalizePages } from "@/worker/words/normalize";
import { createOcr } from "@/worker/words/ocr";
import { isUsableText, openPdf } from "@/worker/words/pdf";
import { readWords } from "@/worker/words/read-words";
import { drawText, makeJpeg2000Pdf, makeScannedPdf } from "../support/drawings";
import { makeImage, makePdf } from "../support/files";

const ocr = createOcr();
afterAll(() => ocr.close());
const signal = new AbortController().signal;

const box = { x0: 0, y0: 0, x1: 10, y1: 10 };
const find = (words: Word[], text: string) => {
  const word = words.find((candidate) => candidate.text === text);
  expect(word, `${text} in ${words.map((candidate) => candidate.text).join(" ")}`).toBeDefined();
  return word!;
};
// the word covers this point, given in page units
function expectAt(word: Word, page: { width: number; height: number }, x: number, y: number) {
  const [px, py] = [(x / page.width) * 10_000, (y / page.height) * 10_000];
  expect(px, "x").toBeGreaterThanOrEqual(word.x);
  expect(px, "x").toBeLessThanOrEqual(word.x + word.w);
  expect(py, "y").toBeGreaterThanOrEqual(word.y);
  expect(py, "y").toBeLessThanOrEqual(word.y + word.h);
}

describe("normalizePages", () => {
  it("numbers words across pages and scales boxes to the page", () => {
    const page = (words: { text: string; box: typeof box }[]) => ({ width: 100, height: 200, words });
    const [first, second] = normalizePages([page([{ text: "a", box }, { text: "\u0000", box }, { text: "b", box: { x0: 90, y0: 0, x1: 140, y1: 10 } }]), page([{ text: "outside", box: { x0: 120, y0: 0, x1: 130, y1: 10 } }, { text: "c", box }])]);
    expect(first!.words).toEqual([{ id: 0, text: "a", x: 0, y: 0, w: 1000, h: 500 }, { id: 1, text: "b", x: 9000, y: 0, w: 1000, h: 500 }]);
    expect(second!.words.map(({ id, text }) => [id, text])).toEqual([[2, "c"]]);
  });
});

describe("text layer", () => {
  it("reads words with boxes around them, without OCR", async () => {
    const { pages, wordSource, pictures } = await readWords({ bytes: makePdf(["Invoice INV-001 total Rp 1.500.000", "Second page has enough words"]), mimeType: "application/pdf" }, ocr, signal);
    expect(wordSource).toBe("PDF_TEXT");
    // a page with its own text never leaves as a picture
    expect(pictures).toEqual([]);
    expect(pages.map((page) => page.words.map((word) => word.text).join(" "))).toEqual(["Invoice INV-001 total Rp 1.500.000", "Second page has enough words"]);
    // drawn at 72, 700 from the bottom left of a 612 x 792 page
    expectAt(pages[0]!.words[0]!, pages[0]!, 75, 792 - 703);
    expect(pages[0]!.words[1]!.x).toBeGreaterThan(pages[0]!.words[0]!.x + pages[0]!.words[0]!.w);
  });

  it("describes a rotated page as it is displayed", async () => {
    const { pages } = await readWords({ bytes: makePdf(["Invoice INV-001 total Rp 1.500.000"], { rotate: 90 }), mimeType: "application/pdf" }, ocr, signal);
    expect([pages[0]!.width, pages[0]!.height]).toEqual([792, 612]);
    expectAt(pages[0]!.words[0]!, pages[0]!, 703, 75);
    expect(pages[0]!.words[1]!.y).toBeGreaterThan(pages[0]!.words[0]!.y);
  });

  it("does not trust an empty or broken text layer", () => {
    const words = (text: string, count: number) => Array.from({ length: count }, () => ({ text, box }));
    expect(isUsableText(words("total", 5))).toBe(true);
    expect(isUsableText(words("total", 4))).toBe(false);
    expect(isUsableText(words("\ue001\ue002", 20))).toBe(false);
  });
});

describe("scan formats", () => {
  it("draws a JPEG 2000 scan, which needs the decoder that ships with the library", async () => {
    const { pdf, close } = await openPdf(makeJpeg2000Pdf());
    const { renderPage } = await import("@/worker/words/render-page");
    const { channels } = await sharp(await renderPage(await pdf.getPage(1))).stats();
    await close();
    // the scan is black; a missing decoder would leave a white page
    expect(channels[0]!.mean).toBeLessThan(10);
  });
});

describe("OCR", { timeout: 25_000 }, () => {
  const [width, height] = [1200, 800];
  const texts = [{ text: "TOKO MAJU", x: 100, y: 100 }, { text: "Subtotal", x: 100, y: 400 }, { text: "1.250.000", x: 800, y: 400 }, { text: "Terima kasih sudah belanja", x: 100, y: 700 }];

  it("finds words where they are printed in an image", async () => {
    const { pages, wordSource } = await readWords({ bytes: new Uint8Array(drawText(width, height, texts)), mimeType: "image/png" }, ocr, signal);
    expect(wordSource).toBe("OCR");
    expect(pages[0]).toMatchObject({ width, height });
    expectAt(find(pages[0]!.words, "Subtotal"), pages[0]!, 150, 390);
    expectAt(find(pages[0]!.words, "1.250.000"), pages[0]!, 850, 390);
  });

  it("applies the orientation a phone stores in the file", async () => {
    // stored lying on its side, with the tag that tells viewers to turn it back
    const photo = await sharp(drawText(width, height, texts)).rotate(-90).jpeg().withExif({ IFD0: { Copyright: "private note" } }).withMetadata({ orientation: 6 }).toBuffer();
    const { pages, pictures } = await readWords({ bytes: new Uint8Array(photo), mimeType: "image/jpeg" }, ocr, signal);
    expect(pages[0]).toMatchObject({ width, height });
    expectAt(find(pages[0]!.words, "1.250.000"), pages[0]!, 850, 390);
    // the picture for the model stands upright and carries nothing else from the phone
    expect(pictures.map((picture) => picture.pageNumber)).toEqual([1]);
    expect(await sharp(pictures[0]!.jpeg).metadata()).toMatchObject({ width, height });
    expect((await sharp(pictures[0]!.jpeg).metadata()).exif).toBeUndefined();
  });

  it("reads print in a shadow and next to a dark table", async () => {
    const shade = Buffer.from(`<svg width="${width}" height="${height}"><defs><linearGradient id="g"><stop offset="0.3" stop-color="#fff"/><stop offset="0.8" stop-color="#555"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#g)"/></svg>`);
    const shaded = await sharp(drawText(width, height, texts)).composite([{ input: shade, blend: "multiply" }]).png().toBuffer();
    const photo = await sharp(shaded).extend({ top: 150, bottom: 150, left: 150, right: 150, background: "#080808" }).jpeg().toBuffer();
    const { pages } = await readWords({ bytes: new Uint8Array(photo), mimeType: "image/jpeg" }, ocr, signal);
    expectAt(find(pages[0]!.words, "1.250.000"), pages[0]!, 1000, 540);
    find(pages[0]!.words, "Subtotal");
  });

  it("reads a scanned PDF page", async () => {
    const { pages, wordSource, pictures } = await readWords({ bytes: await makeScannedPdf(drawText(width, height, texts), width, height), mimeType: "application/pdf" }, ocr, signal);
    expect(wordSource).toBe("OCR");
    expect(pages[0]).toMatchObject({ width: width / 2, height: height / 2 });
    expectAt(find(pages[0]!.words, "1.250.000"), pages[0]!, 425, 195);
    expect(pictures).toHaveLength(1);
  });

  it("reports a tiny or very narrow image as unreadable instead of failing", async () => {
    for (const [w, h] of [[1, 1], [5, 5], [3000, 20], [5000, 1]] as const) {
      const bytes = await sharp({ create: { width: w, height: h, channels: 3, background: "#fff" } }).png().toBuffer();
      await expect(readWords({ bytes: new Uint8Array(bytes), mimeType: "image/png" }, ocr, signal), `${w}x${h}`).rejects.toMatchObject({ reason: "UNREADABLE_DOCUMENT" });
    }
  });

  it("keeps a long receipt wide enough to read, and shrinks an ordinary photo", async () => {
    const size = async (w: number, h: number) => {
      const { width: x, height: y } = await sharp(await takePicture(await sharp({ create: { width: w, height: h, channels: 3, background: "#fff" } }).png().toBuffer())).metadata();
      return [x, y];
    };
    expect(await size(1000, 5000)).toEqual([800, 4000]);
    expect(await size(3000, 4000)).toEqual([1200, 1600]);
    expect(await size(400, 600)).toEqual([400, 600]);
  });

  it("reports a file without words as unreadable", async () => {
    const blank = await sharp({ create: { width: 400, height: 400, channels: 3, background: "#fff" } }).png().toBuffer();
    await expect(readWords({ bytes: new Uint8Array(blank), mimeType: "image/png" }, ocr, signal)).rejects.toMatchObject({ reason: "UNREADABLE_DOCUMENT" });
  });

  it("stops when the job is cancelled, and works again afterwards", async () => {
    const cancelled = new AbortController();
    const running = readWords({ bytes: await makeImage("png", 1500), mimeType: "image/png" }, ocr, cancelled.signal);
    setTimeout(() => cancelled.abort(new Error("cancelled")), 300);
    await expect(running).rejects.toThrow("cancelled");
    const { pages } = await readWords({ bytes: new Uint8Array(drawText(width, height, texts)), mimeType: "image/png" }, ocr, signal);
    find(pages[0]!.words, "Subtotal");
  });
});
