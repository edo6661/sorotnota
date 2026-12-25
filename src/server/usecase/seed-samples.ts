import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Database } from "@/server/db/client";
import { replaceSamples, type SampleRow } from "@/server/repository/samples";
import type { ObjectStorage } from "@/server/storage/object-storage";

// written by scripts/documents/extract-samples.ts
export type StoredSample = Omit<SampleRow, "position" | "storageKey">;

export async function readStoredSamples(directory: string): Promise<StoredSample[]> {
  return JSON.parse(await readFile(path.join(directory, "samples.json"), "utf8")) as StoredSample[];
}

// safe to repeat: files are uploaded again in case the bucket was emptied, rows are updated by key
export async function seedSamples(db: Database, storage: Pick<ObjectStorage, "put">, directory = "samples"): Promise<number> {
  const stored = await readStoredSamples(directory);
  const rows: SampleRow[] = [];
  for (const [position, sample] of stored.entries()) {
    const bytes = new Uint8Array(await readFile(path.join(directory, "files", sample.originalFilename)));
    if (createHash("sha256").update(bytes).digest("hex") !== sample.sha256) throw new Error(`${sample.originalFilename} does not match its stored result`);
    // the hash is part of the key, so a changed sample never replaces the file of an open document
    const storageKey = `samples/${sample.sha256.slice(0, 16)}-${sample.originalFilename}`;
    await storage.put(storageKey, bytes, sample.mimeType);
    rows.push({ ...sample, position, storageKey });
  }
  await replaceSamples(db, rows);
  return rows.length;
}
