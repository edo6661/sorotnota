import type { PgBoss } from "pg-boss";
import type { Transaction } from "@/server/db/client";
import { inTransaction } from "./boss";
import { PROCESS_DOCUMENT } from "./queues";

export type ProcessDocumentJob = { documentId: string; attempt: number };

export async function sendProcessDocument(boss: PgBoss, tx: Transaction, job: ProcessDocumentJob): Promise<void> {
  const id = await boss.send(PROCESS_DOCUMENT, job, inTransaction(tx));
  if (!id) throw new Error("the document was not queued");
}
