import { z } from "zod";
import type { Cursor } from "@/server/repository/documents";
import { AppError } from "./app-error";

// PostgreSQL text such as "2026-12-26 03:00:00.123456+07"; an impossible date must not reach the database
const isTimestamp = (text: string) => z.iso.datetime({ offset: true }).safeParse(text.replace(" ", "T").replace(/([+-]\d\d)$/, "$1:00")).success;
const cursorSchema = z.object({ createdAt: z.string().refine(isTimestamp), id: z.uuid() });

export function badRequest(message: string): AppError {
  return new AppError("BAD_REQUEST", message);
}

export function encodeCursor(cursor: Cursor): string {
  return Buffer.from(JSON.stringify(cursor)).toString("base64url");
}

export function decodeCursor(value: string | null): Cursor | null {
  if (value === null) return null;
  try {
    return cursorSchema.parse(JSON.parse(Buffer.from(value, "base64url").toString("utf8")));
  } catch {
    throw badRequest("The cursor is not valid.");
  }
}

export function parseLimit(value: string | null, fallback = 20, max = 100): number {
  if (value === null) return fallback;
  const limit = /^\d{1,4}$/.test(value) ? Number(value) : 0;
  if (limit < 1 || limit > max) throw badRequest(`The limit must be between 1 and ${max}.`);
  return limit;
}

export const isUuid = (value: string): boolean => z.uuid().safeParse(value).success;
