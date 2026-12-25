import type { Queue } from "pg-boss";

// carries no user data; proves that web, database, and worker are connected
export const SYSTEM_CHECK = "system-check";
export const PROCESS_DOCUMENT = "process-document";
export const PROCESS_DOCUMENT_FAILED = "process-document-failed";
export const FILE_CLEANUP = "file-cleanup";

const HOUR = 3_600;

// a dead-letter queue must exist before the queue that points to it
export const QUEUES: Queue[] = [
  { name: SYSTEM_CHECK, retryLimit: 2, retryDelay: 1, expireInSeconds: 30, retentionSeconds: HOUR, deleteAfterSeconds: HOUR },
  // retries for hours, because nothing else ends a document whose run was lost
  { name: PROCESS_DOCUMENT_FAILED, retryLimit: 100, retryDelay: 5, retryBackoff: true, retryDelayMax: 300, expireInSeconds: 60, deleteAfterSeconds: 24 * HOUR },
  // five OCR pages and three AI calls fit into this time
  { name: PROCESS_DOCUMENT, retryLimit: 2, retryDelay: 5, retryBackoff: true, expireInSeconds: 600, deleteAfterSeconds: 24 * HOUR, deadLetter: PROCESS_DOCUMENT_FAILED },
  { name: FILE_CLEANUP, policy: "singleton", retryLimit: 0, expireInSeconds: 120, retentionSeconds: HOUR, deleteAfterSeconds: HOUR },
];
