import type { MimeType, WordSource } from "@/shared/vocabulary";
import { DocumentFailure } from "../process-document";
import { prepareImage, takePicture } from "./image";
import { normalizePages } from "./normalize";
import type { Ocr } from "./ocr";
import { isUsableText, openPdf, readTextLayer } from "./pdf";
import { MAX_CHARACTERS, MAX_WORDS, type PagePicture, type RawPage, type ReadWords } from "./types";

async function readImage(bytes: Uint8Array, ocr: Ocr, signal: AbortSignal): Promise<RawPage> {
  const { png, width, height, scale } = await prepareImage(bytes);
  const words = await ocr.recognize(png, signal);
  return { width, height, words: words.map(({ text, box }) => ({ text, box: { x0: box.x0 / scale, y0: box.y0 / scale, x1: box.x1 / scale, y1: box.y1 / scale } })) };
}

async function readPdf(bytes: Uint8Array, ocr: Ocr, signal: AbortSignal): Promise<{ pages: RawPage[]; source: WordSource; pictures: PagePicture[] }> {
  const { pdf, close } = await openPdf(bytes);
  try {
    const pages: RawPage[] = [];
    const pictures: PagePicture[] = [];
    for (let number = 1; number <= pdf.numPages; number++) {
      signal.throwIfAborted();
      const page = await pdf.getPage(number);
      const text = await readTextLayer(page);
      if (isUsableText(text.words)) {
        pages.push(text);
      } else {
        const { renderPage } = await import("./render-page");
        const drawing = await renderPage(page);
        const { words, width } = await readImage(drawing, ocr, signal);
        const factor = text.width / width;
        const drawn = words.map(({ text: word, box }) => ({ text: word, box: { x0: box.x0 * factor, y0: box.y0 * factor, x1: box.x1 * factor, y1: box.y1 * factor } }));
        // OCR may find less than a poor text layer; a page without any word still goes to the model as a picture
        if (drawn.length > text.words.length || text.words.length === 0) {
          pages.push({ ...text, words: drawn });
          pictures.push({ pageNumber: number, jpeg: await takePicture(drawing) });
        } else {
          pages.push(text);
        }
      }
      page.cleanup();
    }
    return { pages, pictures, source: pictures.length === 0 ? "PDF_TEXT" : pictures.length === pages.length ? "OCR" : "MIXED" };
  } finally {
    await close();
  }
}

export async function readWords(file: { bytes: Uint8Array; mimeType: MimeType }, ocr: Ocr, signal: AbortSignal): Promise<ReadWords> {
  const { pages, source, pictures } =
    file.mimeType === "application/pdf" ? await readPdf(file.bytes, ocr, signal) : { pages: [await readImage(file.bytes, ocr, signal)], source: "OCR" as const, pictures: [{ pageNumber: 1, jpeg: await takePicture(file.bytes) }] };
  const normalized = normalizePages(pages);
  const count = normalized.reduce((sum, page) => sum + page.words.length, 0);
  if (count === 0) throw new DocumentFailure("UNREADABLE_DOCUMENT");
  const characters = normalized.reduce((sum, page) => sum + page.words.reduce((length, word) => length + word.text.length, 0), 0);
  if (count > MAX_WORDS || characters > MAX_CHARACTERS) throw new DocumentFailure("TOO_MUCH_CONTENT");
  return { pages: normalized, wordSource: source, pictures };
}
