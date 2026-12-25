# 1. A separate worker with PostgreSQL as the queue

**Status:** accepted

## Context
Reading a document takes seconds to minutes and needs hundreds of megabytes of memory for OCR. A web request should not wait for that or share its memory. The demo runs on one small server.

## Decision
Two processes from one codebase: the web app and a worker. Jobs go through pg-boss, which keeps them in the PostgreSQL database that already holds the documents. The document row, its quota, and its job are written in one transaction.

Every run gets its own `run_id`. The worker may only save while the document still carries that number.

## Consequences
- No Redis or broker to run, back up, or keep in sync. A document can never exist without its job.
- A job may run twice; only the latest run may save, and a late result is dropped.
- Throughput is limited by one database. That is far above what this demo needs, and a broker could replace the queue module later.
