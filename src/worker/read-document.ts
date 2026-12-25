import type { ObjectStorage } from "@/server/storage/object-storage";
import { log } from "@/server/log";
import { DocumentFailure, type DocumentReader } from "./process-document";
import type { Ocr } from "./words/ocr";
import { readWords } from "./words/read-words";

// the words are ready here; extracting values from them follows
export function createReader({ storage, ocr }: { storage: ObjectStorage; ocr: Ocr }): DocumentReader {
  return async (document, signal) => {
    const stored = await storage.get(document.storageKey);
    if (!stored) throw new Error("the uploaded file is missing");
    const bytes = new Uint8Array(await new Response(stored.body).arrayBuffer());
    const { pages, wordSource } = await readWords({ bytes, mimeType: document.mimeType }, ocr, signal);
    log.info("words read", { documentId: document.id, wordSource, words: pages.reduce((sum, page) => sum + page.words.length, 0) });
    throw new DocumentFailure("AI_UNAVAILABLE");
  };
}
