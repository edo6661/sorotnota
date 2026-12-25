import { fileTooLarge } from "@/server/files/inspect";
import { MAX_FILE_BYTES } from "@/shared/documents";
import { AppError } from "./app-error";

const FORM_OVERHEAD_BYTES = 64 * 1024;
const MAX_NAME_LENGTH = 255;

async function readCapped(request: Request, maxBytes: number): Promise<Uint8Array<ArrayBuffer>> {
  if (Number(request.headers.get("content-length") ?? 0) > maxBytes) throw fileTooLarge();
  const chunks: Uint8Array[] = [];
  let size = 0;
  // the header can be missing or wrong, so count what really arrives
  for await (const chunk of request.body ?? []) {
    size += chunk.byteLength;
    if (size > maxBytes) throw fileTooLarge();
    chunks.push(chunk);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

// display only; the storage key never uses it
export function cleanFilename(name: string): string {
  const cleaned = name.replace(/^.*[\\/]/, "").replace(/[\p{Cc}\p{Cf}\p{Cs}]/gu, "").trim();
  if (cleaned.length <= MAX_NAME_LENGTH) return cleaned || "document";
  const extension = cleaned.match(/\.\w{1,8}$/)?.[0] ?? "";
  return cleaned.slice(0, MAX_NAME_LENGTH - extension.length).replace(/[\ud800-\udbff]$/, "") + extension;
}

export async function readUploadedFile(request: Request): Promise<{ bytes: Uint8Array; filename: string }> {
  const type = request.headers.get("content-type") ?? "";
  if (!type.toLowerCase().startsWith("multipart/form-data")) throw new AppError("BAD_REQUEST", "Send the file as multipart form data.");
  const body = await readCapped(request, MAX_FILE_BYTES + FORM_OVERHEAD_BYTES);
  let file: FormDataEntryValue | null;
  try {
    file = (await new Response(body, { headers: { "Content-Type": type } }).formData()).get("file");
  } catch {
    throw new AppError("BAD_REQUEST", "The form data could not be read.");
  }
  if (!(file instanceof File)) throw new AppError("BAD_REQUEST", "The field \"file\" is missing.");
  if (file.size > MAX_FILE_BYTES) throw fileTooLarge();
  return { bytes: new Uint8Array(await file.arrayBuffer()), filename: cleanFilename(file.name) };
}
