import type { PgBoss } from "pg-boss";
import { getPool } from "@/server/db/client";
import { createBoss } from "./boss";

const shared = globalThis as typeof globalThis & { __sorotnotaBoss?: Promise<PgBoss> };

export function getBoss(): Promise<PgBoss> {
  shared.__sorotnotaBoss ??= createBoss(getPool(), "sender")
    .start()
    .catch((error: unknown) => {
      // the next request tries again instead of keeping a failed start
      shared.__sorotnotaBoss = undefined;
      throw error;
    });
  return shared.__sorotnotaBoss;
}
