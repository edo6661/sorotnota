import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import { getEnv } from "@/server/config/env";
import { log } from "@/server/log";
import * as schema from "./schema";

export type Database = NodePgDatabase<typeof schema>;
export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

export function createPool(connectionString: string, max = 10): pg.Pool {
  const pool = new pg.Pool({ connectionString, max, connectionTimeoutMillis: 5_000, idleTimeoutMillis: 30_000, keepAlive: true });
  // without a listener, a dropped idle connection would crash the process
  pool.on("error", (error) => log.error("idle database connection lost", error));
  // the pool listens only while a client is idle; a transaction needs its own listener
  pool.on("connect", (client) => client.on("error", (error) => log.warn("database connection lost", { error: error.message })));
  return pool;
}

export function createDatabase(pool: pg.Pool): Database {
  return drizzle(pool, { schema, casing: "snake_case" });
}

// kept on globalThis because development reloads re-evaluate this module
const shared = globalThis as typeof globalThis & { __sorotnotaPool?: pg.Pool };

export function getPool(): pg.Pool {
  shared.__sorotnotaPool ??= createPool(getEnv().DATABASE_URL);
  return shared.__sorotnotaPool;
}

let database: Database | undefined;

export function getDatabase(): Database {
  database ??= createDatabase(getPool());
  return database;
}

export async function isDatabaseUp(pool: pg.Pool, timeoutMs = 2_000): Promise<boolean> {
  const timeout = Promise.withResolvers<false>();
  const timer = setTimeout(() => timeout.resolve(false), timeoutMs);
  try {
    return await Promise.race([pool.query("select 1").then(() => true), timeout.promise]);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
