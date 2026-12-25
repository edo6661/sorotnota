import type { Queue } from "pg-boss";

// carries no user data; proves that web, database, and worker are connected
export const SYSTEM_CHECK = "system-check";

export const QUEUES: Queue[] = [{ name: SYSTEM_CHECK, retryLimit: 2, retryDelay: 1, expireInSeconds: 30, retentionSeconds: 3_600, deleteAfterSeconds: 3_600 }];
