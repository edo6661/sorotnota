import type { z } from "zod";
import { fieldPath } from "@/shared/corrections";
import { AppError } from "./app-error";
import { badRequest } from "./query";

// 200 lines with the longest descriptions fit well inside
const MAX_JSON_BYTES = 1024 * 1024;
// more than any form has fields to point at
const MAX_REPORTED = 1_000;

export function invalidFields(paths: string[]): AppError {
  return new AppError("VALIDATION_FAILED", "Some values are not valid.", { paths });
}

export async function readJson<T extends z.ZodType>(request: Request, schema: T): Promise<z.output<T>> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of request.body ?? []) {
    size += chunk.byteLength;
    if (size > MAX_JSON_BYTES) throw badRequest("The request is too large.");
    chunks.push(chunk);
  }
  let body: unknown;
  try {
    body = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks)));
  } catch {
    throw badRequest("The request is not valid JSON.");
  }
  const parsed = schema.safeParse(body);
  if (parsed.success) return parsed.data;
  const paths = parsed.error.issues.slice(0, MAX_REPORTED).map((issue) => fieldPath(issue.path, body)).filter((path) => path !== null);
  throw invalidFields([...new Set(paths)]);
}
