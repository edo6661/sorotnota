import { ApiError, toApiError } from "@/lib/api-client";
import { correct, type Change, type Edit, type Edits, type Value } from "@/shared/correct";
import type { DocumentDetail, LineItem } from "@/shared/documents";
import type { Word } from "@/shared/extraction";
import { LINE_FIELD_KEYS } from "@/shared/extraction";
import { validate, type Flag } from "@/shared/validation";
import { parsePath } from "./active-source";
import { parseInput, pickWord, type Problem } from "./fields";

export type Decision = "approve" | "reject" | "reopen";
export type Warning = Pick<Flag, "code" | "path">;
export type SessionApi = {
  save: (edits: Edits & { revision: number }) => Promise<DocumentDetail>;
  load: () => Promise<DocumentDetail>;
  decide: (decision: Decision, revision: number, confirmed: Warning[]) => Promise<DocumentDetail>;
  wait: (ms: number) => Promise<void>;
};

// `from` is the saved value and `to` the one that could not be saved
export type SaveState = { kind: "saved" } | { kind: "saving" } | { kind: "retrying" } | { kind: "failed"; error: ApiError } | { kind: "conflict"; latest: DocumentDetail; changes: Change[] };
export type Typing = { text: string; problem?: Problem };
export type Snapshot = {
  // the saved document with every edit that is still on its way
  document: DocumentDetail;
  flags: Flag[];
  save: SaveState;
  // values that were not saved because the document changed elsewhere
  kept: Change[];
  deleted: { line: LineItem; index: number } | null;
};

const NONE: Edits = {};
const RETRY_DELAYS_MS = [1_000, 3_000, 8_000];
const TEMPORARY = new Set(["NETWORK_ERROR", "SERVICE_UNAVAILABLE", "INTERNAL_ERROR", "RATE_LIMITED"]);
const isEmpty = (edits: Edits) => !edits.lineItems && Object.keys(edits.fields ?? {}).length === 0;

export function mergeEdits(first: Edits, second: Edits): Edits {
  const earlier = new Map(first.lineItems?.map((line) => [line.id, line]));
  const lineItems = second.lineItems?.map((line) => ({ ...earlier.get(line.id), ...line })) ?? first.lineItems;
  return { fields: { ...first.fields, ...second.fields }, ...(lineItems ? { lineItems } : {}) };
}

// holds one review: edits show at once, are saved one request at a time, and are never lost silently
export class ReviewSession {
  private server: DocumentDetail;
  private sending: Edits = NONE;
  private waiting: Edits = NONE;
  private save: SaveState = { kind: "saved" };
  private kept: Change[] = [];
  private deleted: Snapshot["deleted"] = null;
  private running: Promise<void> | null = null;
  private typing = new Map<string, Typing>();
  private picked: { path: string; words: Word[] } | null = null;
  private active: string | null = null;
  private listeners = new Set<() => void>();
  private snapshot: Snapshot;

  constructor(
    document: DocumentDetail,
    private readonly api: SessionApi,
  ) {
    this.server = document;
    this.snapshot = this.build();
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  getSnapshot = (): Snapshot => this.snapshot;
  getTyping = (path: string): Typing | undefined => this.typing.get(path);
  hasUnsaved = (): boolean => this.running !== null || !isEmpty(this.waiting);
  firstProblem = (): string | null => [...this.typing].find(([, typing]) => typing.problem)?.[0] ?? null;

  private build(): Snapshot {
    const edits = mergeEdits(this.sending, this.waiting);
    const document = isEmpty(edits) ? this.server : { ...this.server, ...pickValues(correct(this.server, edits)) };
    const flags = document === this.server ? document.flags : validate({ ...document, possibleDuplicate: document.duplicateOf !== null });
    return { document, flags, save: this.save, kept: this.kept, deleted: this.deleted };
  }

  private publish() {
    this.snapshot = this.build();
    this.notify();
  }
  private notify() {
    for (const listener of this.listeners) listener();
  }

  // newer data from polling or another tab; never replaces values that are not saved yet
  sync(document: DocumentDetail) {
    if (document === this.server || this.hasUnsaved() || document.revision < this.server.revision) return;
    this.server = document;
    this.publish();
  }

  type(path: string, text: string) {
    this.typing.set(path, { text });
    this.picked = null;
    this.notify();
  }

  // Escape: forgets the typed text; false when there was none
  forget(path: string): boolean {
    const had = this.typing.delete(path);
    if (had) this.notify();
    return had;
  }

  // reads the typed text; a value that cannot be read stays as text next to its problem
  commit(path: string): boolean {
    const typing = this.typing.get(path);
    if (!typing) return true;
    const parsed = parseInput(path, typing.text);
    if ("problem" in parsed) {
      this.typing.set(path, { text: typing.text, problem: parsed.problem });
      this.notify();
      return false;
    }
    this.typing.delete(path);
    this.set(path, { value: parsed.value });
    this.notify();
    return true;
  }

  getActive = (): string | null => this.active;
  // a new active field starts a new selection of words
  activate(path: string | null) {
    if (this.active === path) return;
    this.active = path;
    this.picked = null;
    this.notify();
  }

  // null when the word was used
  pick(path: string, word: Word, words: Word[]): Problem | null {
    const earlier = this.picked?.path === path ? this.picked.words : [];
    const result = pickWord(path, word, words, earlier);
    if ("problem" in result) return result.problem;
    this.typing.delete(path);
    this.picked = { path, words: [...earlier.filter((item) => item.id !== word.id), word] };
    this.set(path, result);
    this.notify();
    return null;
  }

  set(path: string, edit: Edit) {
    const field = parsePath(path);
    if (!field) return;
    if (field.kind === "header") return this.queue({ fields: { [field.key]: edit } });
    const lines = this.snapshot.document.lineItems;
    if (!lines.some((line) => line.id === field.lineId)) return;
    this.queue({ lineItems: lines.map((line) => (line.id === field.lineId ? { id: line.id, [field.key]: edit } : { id: line.id })) });
  }

  addLine(): string {
    const id = crypto.randomUUID();
    this.queue({ lineItems: [...this.snapshot.document.lineItems.map((line) => ({ id: line.id })), { id }] });
    return id;
  }

  deleteLine(id: string) {
    const lines = this.snapshot.document.lineItems;
    const index = lines.findIndex((line) => line.id === id);
    if (index === -1) return;
    for (const key of LINE_FIELD_KEYS) this.typing.delete(`lineItems.${id}.${key}`);
    this.queue({ lineItems: lines.filter((line) => line.id !== id).map((line) => ({ id: line.id })) });
    this.deleted = { line: lines[index]!, index };
    this.publish();
  }

  undoDelete(): string | null {
    if (!this.deleted) return null;
    const { line, index } = this.deleted;
    const edit = (key: (typeof LINE_FIELD_KEYS)[number]): Edit => ({ value: line[key], wordIds: line.sources[key]?.wordIds ?? [] });
    const lines: NonNullable<Edits["lineItems"]> = this.snapshot.document.lineItems.map((item) => ({ id: item.id }));
    lines.splice(index, 0, { id: line.id, description: edit("description"), quantity: edit("quantity"), unitPrice: edit("unitPrice"), lineTotal: edit("lineTotal") });
    this.queue({ lineItems: lines });
    return line.id;
  }

  private queue(edits: Edits) {
    if (correct(this.snapshot.document, edits).changes.length === 0) return;
    this.deleted = null;
    this.waiting = mergeEdits(this.waiting, edits);
    this.publish();
    // a conflict waits for the person
    if (this.save.kind !== "conflict") void this.run();
  }

  // saves everything; false when something could not be saved
  async flush(): Promise<boolean> {
    if (this.save.kind === "conflict") return false;
    await this.run();
    return isEmpty(this.waiting);
  }

  private run(): Promise<void> {
    if (this.running) return this.running;
    if (isEmpty(this.waiting)) return Promise.resolve();
    this.running = this.saveAll();
    return this.running;
  }

  private async saveAll() {
    let attempt = 0;
    try {
      while (!isEmpty(this.waiting)) {
        this.sending = this.waiting;
        this.waiting = NONE;
        this.save = { kind: this.save.kind === "retrying" ? "retrying" : "saving" };
        this.publish();
        try {
          this.server = await this.api.save({ revision: this.server.revision, ...this.sending });
          this.sending = NONE;
          this.save = { kind: "saving" };
          attempt = 0;
          continue;
        } catch (caught) {
          this.waiting = mergeEdits(this.sending, this.waiting);
          this.sending = NONE;
          const error = toApiError(caught);
          if (error.code === "REVISION_CONFLICT" || error.code === "INVALID_STATUS") {
            if (await this.settledElsewhere()) continue;
            return;
          }
          const delay = RETRY_DELAYS_MS[attempt];
          if (!TEMPORARY.has(error.code) || delay === undefined) {
            this.save = { kind: "failed", error };
            return;
          }
          attempt += 1;
          this.save = { kind: "retrying" };
          this.publish();
          await this.api.wait(delay);
        }
      }
      this.save = { kind: "saved" };
    } finally {
      // in the same step as the last check, so an edit cannot slip in between
      this.running = null;
      this.publish();
    }
  }

  // true when a save that seemed lost had arrived after all
  private async settledElsewhere(): Promise<boolean> {
    let latest: DocumentDetail;
    try {
      latest = await this.api.load();
    } catch (caught) {
      this.save = { kind: "failed", error: toApiError(caught) };
      return false;
    }
    const { changes } = correct(latest, this.waiting);
    if (changes.length > 0) {
      this.save = { kind: "conflict", latest, changes };
      return false;
    }
    this.server = latest;
    this.waiting = NONE;
    return true;
  }

  // takes the saved version and keeps the own values within reach
  loadLatest() {
    if (this.save.kind !== "conflict") return;
    this.kept = this.save.changes;
    this.server = this.save.latest;
    this.waiting = NONE;
    this.typing.clear();
    this.save = { kind: "saved" };
    this.publish();
  }

  reapply(change: Change) {
    this.kept = this.kept.filter((item) => item !== change);
    if (isValue(change.to)) this.set(change.path, { value: change.to });
    this.publish();
  }
  dropKept() {
    this.kept = [];
    this.publish();
  }

  async decide(decision: Decision, confirmed: Warning[] = []): Promise<void> {
    try {
      this.server = await this.api.decide(decision, this.server.revision, confirmed);
      this.deleted = null;
      this.kept = [];
    } catch (caught) {
      const { code } = toApiError(caught);
      // show what is stored now next to the message
      if (code === "REVISION_CONFLICT" || code === "INVALID_STATUS" || code === "WARNINGS_NOT_CONFIRMED") this.server = await this.api.load().catch(() => this.server);
      throw caught;
    } finally {
      this.publish();
    }
  }
}

export const isValue = (value: Change["to"]): value is Value => value === null || typeof value !== "object";
const pickValues = ({ fields, sources, lineItems }: ReturnType<typeof correct>) => ({ fields, sources, lineItems });
