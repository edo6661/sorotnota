export type StoredObject = { body: ReadableStream<Uint8Array>; size: number | undefined };

export type ListedObject = { key: string; modifiedAt: Date };

export interface ObjectStorage {
  put(key: string, body: Uint8Array, contentType: string): Promise<void>;
  // null when the object does not exist
  get(key: string): Promise<StoredObject | null>;
  // idempotent: deleting a missing object succeeds
  delete(key: string): Promise<void>;
  // one array per response page
  list(prefix: string): AsyncIterable<ListedObject[]>;
}
