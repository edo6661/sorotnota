import { randomBytes } from "node:crypto";
import pg from "pg";
import type { TestProject } from "vitest/node";
import { createPool } from "@/server/db/client";
import { runMigrations } from "@/server/db/migrate";
import { setupQueues } from "@/server/queue/boss";
import { ensureBucket } from "@/server/storage/s3";
import { TEST_DATABASE_URL, TEST_S3 } from "./env";

declare module "vitest" {
  interface ProvidedContext {
    templateDatabase: string;
  }
}

// migrates one throwaway template from zero; every test file clones it
export default async function setup(project: TestProject) {
  const template = `sorotnota_test_${randomBytes(4).toString("hex")}`;
  const admin = new pg.Client({ connectionString: TEST_DATABASE_URL });
  await admin.connect();
  await admin.query(`create database ${template}`);

  const url = new URL(TEST_DATABASE_URL);
  url.pathname = `/${template}`;
  const teardown = async () => {
    await admin.query(`drop database if exists ${template} with (force)`);
    await admin.end();
  };

  const pool = createPool(url.href, 2);
  try {
    await runMigrations(pool);
    await setupQueues(pool);
    await ensureBucket(TEST_S3);
    await pool.end();
  } catch (error) {
    await pool.end();
    await teardown();
    throw error;
  }
  project.provide("templateDatabase", template);
  return teardown;
}
