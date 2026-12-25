import { DrizzleQueryError } from "drizzle-orm";
import pg from "pg";

export const FOREIGN_KEY_VIOLATION = "23503";

export function postgresError(error: unknown): pg.DatabaseError | null {
  const cause = error instanceof DrizzleQueryError ? error.cause : error;
  return cause instanceof pg.DatabaseError ? cause : null;
}
