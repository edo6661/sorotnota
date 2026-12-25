import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDatabase, type TestDatabase } from "../support/database";

let test: TestDatabase;
let workspaceId: string;

beforeAll(async () => {
  test = await createTestDatabase();
  const result = await test.pool.query("insert into workspaces (token_hash, expires_at) values ($1, now() + interval '1 day') returning id", ["a".repeat(64)]);
  workspaceId = result.rows[0].id;
});
afterAll(() => test.drop());

function insertDocument(columns: Record<string, unknown> = {}) {
  const row = {
    workspace_id: workspaceId,
    source: "UPLOAD",
    original_filename: "receipt.png",
    mime_type: "image/png",
    byte_size: 10,
    page_count: 1,
    sha256: randomUUID().replaceAll("-", "").repeat(2),
    storage_key: `uploads/${randomUUID()}`,
    ...columns,
  };
  const names = Object.keys(row);
  return test.pool.query(`insert into documents (${names.join(", ")}) values (${names.map((_, i) => `$${i + 1}`).join(", ")}) returning id`, Object.values(row));
}

describe("documents constraints", () => {
  it("accepts a queued upload", async () => {
    await expect(insertDocument()).resolves.toMatchObject({ rowCount: 1 });
  });

  it.each([
    ["documents_failed_reason_ck", { status: "FAILED" }],
    ["documents_failed_reason_ck", { failure_reason: "PROCESSING_ERROR" }],
    ["documents_processing_run_ck", { status: "PROCESSING" }],
    ["documents_processing_run_ck", { run_id: randomUUID() }],
    ["documents_sample_key_ck", { source: "SAMPLE" }],
    ["documents_approved_complete_ck", { status: "APPROVED", vendor: "Toko Contoh" }],
    ["documents_vendor_ck", { vendor: " \t" }],
    ["documents_total_ck", { total_minor: -1 }],
    ["documents_total_ck", { total_minor: "10000000000001" }],
    ["documents_page_count_ck", { page_count: 6 }],
    ["documents_byte_size_ck", { byte_size: 10_485_761 }],
    ["documents_mime_type_ck", { mime_type: "image/gif" }],
  ])("%s rejects %o", async (constraint, columns) => {
    await expect(insertDocument(columns)).rejects.toMatchObject({ constraint });
  });

  it("allows one document per workspace, source, and hash", async () => {
    const sha256 = "b".repeat(64);
    await insertDocument({ sha256 });
    await expect(insertDocument({ sha256 })).rejects.toMatchObject({ constraint: "documents_ws_source_sha_uq" });
  });
});

describe("other constraints", () => {
  it("swaps line positions inside one transaction, but rejects a duplicate at commit", async () => {
    const documentId = (await insertDocument()).rows[0].id;
    const [first, second] = [randomUUID(), randomUUID()];
    await test.pool.query("insert into line_items (document_id, id, position) values ($1, $2, 0), ($1, $3, 1)", [documentId, first, second]);
    await test.pool.query("update line_items set position = 1 - position where document_id = $1", [documentId]);
    const client = await test.pool.connect();
    try {
      await client.query("begin");
      await client.query("update line_items set position = 1 where id = $1", [first]);
      await client.query("update line_items set position = 0 where id = $1", [second]);
      await client.query("commit");
      await client.query("begin");
      await client.query("update line_items set position = 0 where id = $1", [first]);
      await expect(client.query("commit")).rejects.toMatchObject({ constraint: "line_items_document_position_uq" });
    } finally {
      client.release();
    }
  });

  it("never queues a sample file for deletion", async () => {
    await expect(test.pool.query("insert into file_deletions (storage_key) values ('samples/a.pdf')")).rejects.toMatchObject({ constraint: "file_deletions_storage_key_ck" });
  });

  it("deletes all document data with the workspace", async () => {
    const workspace = await test.pool.query("insert into workspaces (token_hash, expires_at) values ($1, now()) returning id", ["c".repeat(64)]);
    const documentId = (await insertDocument({ workspace_id: workspace.rows[0].id })).rows[0].id;
    await test.pool.query("insert into document_events (document_id, type, revision) values ($1, 'EXTRACTED', 1)", [documentId]);
    await test.pool.query("delete from workspaces where id = $1", [workspace.rows[0].id]);
    const left = await test.pool.query("select (select count(*) from documents where id = $1) + (select count(*) from document_events where document_id = $1) as n", [documentId]);
    expect(left.rows[0].n).toBe("0");
  });
});
