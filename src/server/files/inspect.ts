import { AppError } from "@/server/http/app-error";
import { MAX_FILE_BYTES, MAX_PAGES } from "@/shared/documents";
import { log } from "@/server/log";
import type { MimeType } from "@/shared/vocabulary";
import { createGate } from "./gate";
import { countPdfPages } from "./pdf-pages";

// a small file can still decode to gigabytes, so the pixel count is limited too
const MAX_PIXELS = 40_000_000;
// both checks can need hundreds of megabytes
const inTurn = createGate(2, 10, () => new AppError("SERVICE_UNAVAILABLE", "Too many files are being checked. Try again."));

export type InspectedFile = { mimeType: MimeType; pageCount: number };

export function detectMimeType(bytes: Uint8Array): MimeType | null {
  const startsWith = (...signature: number[]) => signature.every((value, index) => bytes[index] === value);
  if (startsWith(0xff, 0xd8, 0xff)) return "image/jpeg";
  if (startsWith(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  // the PDF header may follow a few stray bytes
  if (Buffer.from(bytes.subarray(0, 1024)).includes("%PDF-")) return "application/pdf";
  return null;
}

async function readPageCount(bytes: Uint8Array): Promise<number> {
  const result = await countPdfPages(bytes);
  if ("pages" in result) return result.pages;
  if (result.failure === "ENCRYPTED") throw new AppError("FILE_ENCRYPTED", "This PDF is protected by a password.");
  log.warn("PDF refused", { reason: result.failure, detail: result.detail });
  throw new AppError("FILE_CORRUPT", "This file is damaged.");
}

async function checkImage(bytes: Uint8Array): Promise<void> {
  const { default: sharp } = await import("sharp");
  try {
    // decoding to a tiny image reads all data, which exposes truncated files
    await sharp(bytes, { failOn: "truncated", limitInputPixels: MAX_PIXELS }).resize(16, 16, { fit: "inside" }).raw().toBuffer();
  } catch {
    throw new AppError("FILE_CORRUPT", "This file is damaged.");
  }
}

export async function inspectFile(bytes: Uint8Array): Promise<InspectedFile> {
  if (bytes.byteLength > MAX_FILE_BYTES) throw fileTooLarge();
  if (bytes.byteLength === 0) throw new AppError("FILE_CORRUPT", "This file is empty.");
  const mimeType = detectMimeType(bytes);
  if (!mimeType) throw new AppError("UNSUPPORTED_FILE_TYPE", "Only PDF, JPG, and PNG files are supported.");
  if (mimeType !== "application/pdf") {
    await inTurn(() => checkImage(bytes));
    return { mimeType, pageCount: 1 };
  }
  const pageCount = await inTurn(() => readPageCount(bytes));
  if (pageCount > MAX_PAGES) throw new AppError("TOO_MANY_PAGES", `This file has more than ${MAX_PAGES} pages.`, { maxPages: MAX_PAGES, pages: pageCount });
  return { mimeType, pageCount };
}

export function fileTooLarge(): AppError {
  return new AppError("FILE_TOO_LARGE", "This file is larger than 10 MB.", { maxBytes: MAX_FILE_BYTES });
}
