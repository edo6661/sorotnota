import { getDatabase } from "@/server/db/client";
import { fileResponse, handle } from "@/server/http/respond";
import { notFound } from "@/server/http/session";
import { findSample } from "@/server/repository/samples";
import { getStorage } from "@/server/storage/shared";

export const GET = handle(async (_request: Request, context: { params: Promise<{ key: string }> }) => {
  const sample = await findSample(getDatabase(), (await context.params).key);
  const stored = sample && (await getStorage().get(sample.storageKey));
  if (!stored) throw notFound();
  return fileResponse(stored.body, { contentType: sample.mimeType, filename: sample.originalFilename, size: stored.size, disposition: "attachment" });
});
