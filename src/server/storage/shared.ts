import { getEnv } from "@/server/config/env";
import type { ObjectStorage } from "./object-storage";
import { createS3Storage } from "./s3";

let storage: ObjectStorage | undefined;

export function getStorage(): ObjectStorage {
  storage ??= createS3Storage(getEnv());
  return storage;
}
