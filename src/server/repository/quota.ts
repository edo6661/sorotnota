import { and, eq, sql } from "drizzle-orm";
import type { Database, Transaction } from "@/server/db/client";
import { quotaUsage } from "@/server/db/schema";
import { AppError } from "@/server/http/app-error";
import { nextJakartaMidnight, TIME_ZONE } from "@/shared/time";
import type { QuotaScope } from "@/shared/vocabulary";

export type QuotaLimits = Record<QuotaScope, number>;

const today = sql`(now() at time zone ${sql.raw(`'${TIME_ZONE}'`)})::date`;

// one unit in every scope, always in the same order; call it inside the transaction that needs it
export async function claimQuota(tx: Transaction, limits: QuotaLimits, owner: { workspaceId: string; ipKey: string }): Promise<void> {
  const keys: [QuotaScope, string][] = [["WORKSPACE", owner.workspaceId], ["IP", owner.ipKey], ["TOTAL", "*"]];
  for (const [scope, scopeKey] of keys) {
    // the insert path of the upsert has no limit check, so 0 must stop here
    const claimed =
      limits[scope] > 0 &&
      (
        await tx
          .insert(quotaUsage)
          .values({ day: today, scope, scopeKey, used: 1 })
          .onConflictDoUpdate({
            target: [quotaUsage.day, quotaUsage.scope, quotaUsage.scopeKey],
            set: { used: sql`${quotaUsage.used} + 1` },
            setWhere: sql`${quotaUsage.used} < ${limits[scope]}`,
          })
          .returning({ used: quotaUsage.used })
      ).length > 0;
    if (!claimed) throw new AppError("QUOTA_EXCEEDED", "The daily limit was reached.", { scope, resetsAt: nextJakartaMidnight(new Date()).toISOString() });
  }
}

export async function readUsage(db: Database, scope: QuotaScope, scopeKey: string): Promise<number> {
  const [row] = await db.select({ used: quotaUsage.used }).from(quotaUsage).where(and(eq(quotaUsage.day, today), eq(quotaUsage.scope, scope), eq(quotaUsage.scopeKey, scopeKey)));
  return row?.used ?? 0;
}
