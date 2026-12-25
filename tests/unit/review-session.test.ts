import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { mergeEdits, ReviewSession, type SessionApi } from "@/features/review/session";
import { ApiError } from "@/lib/api-client";
import { correct } from "@/shared/correct";
import type { DocumentDetail, LineItem } from "@/shared/documents";
import { validate } from "@/shared/validation";

const line = (description: string): LineItem => ({ id: randomUUID(), extractionIndex: 0, description, quantity: "1", unitPrice: 100, lineTotal: 100, sources: {} });
function makeDocument(values: Partial<DocumentDetail> = {}): DocumentDetail {
  return {
    id: "d", source: "UPLOAD", sampleKey: null, originalFilename: "a.pdf", mimeType: "application/pdf", byteSize: 1, pageCount: 1, status: "NEEDS_REVIEW", failureReason: null, documentType: "RECEIPT", revision: 1, createdAt: "", updatedAt: "",
    fields: { vendor: "Toko", documentNumber: null, issueDate: "2026-12-01", dueDate: null, currency: "IDR", subtotal: 200, discount: null, tax: null, serviceCharge: null, total: 200, taxIncluded: false },
    sources: {}, lineItems: [line("Kopi"), line("Teh")], flags: [], duplicateOf: null, original: null, ...values,
  };
}

// behaves like the real endpoint: checks the revision, then applies the same function
function makeServer(document: DocumentDetail) {
  const server = { document, saves: 0, failures: [] as ApiError[], beforeSave: () => Promise.resolve() };
  const api: SessionApi = {
    async save({ revision, ...edits }) {
      server.saves += 1;
      await server.beforeSave();
      const failure = server.failures.shift();
      if (failure) throw failure;
      if (server.document.status !== "NEEDS_REVIEW") throw new ApiError("INVALID_STATUS");
      if (revision !== server.document.revision) throw new ApiError("REVISION_CONFLICT");
      const { fields, sources, lineItems, changes } = correct(server.document, edits);
      if (changes.length > 0) server.document = { ...server.document, fields, sources, lineItems, flags: validate({ fields, sources, lineItems, possibleDuplicate: false }), revision: revision + 1 };
      return server.document;
    },
    load: async () => server.document,
    decide: async () => {
      server.document = { ...server.document, status: "APPROVED", revision: server.document.revision + 1 };
      return server.document;
    },
    wait: vi.fn(async () => {}),
  };
  const session = new ReviewSession(document, api);
  // someone else saves
  const elsewhere = (edits: Parameters<typeof correct>[1], values: Partial<DocumentDetail> = {}) => {
    const { fields, sources, lineItems } = correct(server.document, edits);
    server.document = { ...server.document, fields, sources, lineItems, revision: server.document.revision + 1, ...values };
  };
  return { server, session, api, elsewhere };
}

describe("ReviewSession", () => {
  it("shows an edit and its flags at once, then saves it", async () => {
    const { server, session } = makeServer(makeDocument());
    session.type("total", "Rp 9");
    expect(session.getSnapshot().document.fields.total).toBe(200);
    expect(session.commit("total")).toBe(true);
    expect(session.getSnapshot()).toMatchObject({ document: { fields: { total: 900 }, sources: { total: { origin: "USER" } } }, flags: [{ code: "TOTAL_MISMATCH" }], save: { kind: "saving" } });
    expect(await session.flush()).toBe(true);
    expect(server.document).toMatchObject({ revision: 2, fields: { total: 900 } });
    expect(session.getSnapshot().save).toEqual({ kind: "saved" });
  });

  it("sends edits made during a save afterwards, in one request", async () => {
    const { server, session } = makeServer(makeDocument());
    const [first, second] = server.document.lineItems;
    session.set("vendor", { value: "A" });
    session.set("total", { value: 1 });
    session.set(`lineItems.${first!.id}.quantity`, { value: "2" });
    session.set(`lineItems.${second!.id}.quantity`, { value: "3" });
    const added = session.addLine();
    session.set(`lineItems.${added}.description`, { value: "Roti" });
    session.deleteLine(first!.id);
    await session.flush();
    expect(server.saves).toBe(2);
    expect(server.document).toMatchObject({ fields: { vendor: "A", total: 1 }, lineItems: [{ quantity: "3" }, { description: "Roti" }] });
    expect(session.getSnapshot().document).toEqual(server.document);
  });

  it("keeps text that cannot be read, and saves nothing", async () => {
    const { server, session } = makeServer(makeDocument());
    session.type("total", "about 5");
    expect(session.commit("total")).toBe(false);
    expect(session.getTyping("total")).toEqual({ text: "about 5", problem: "amount" });
    expect(session.firstProblem()).toBe("total");
    session.type("subtotal", "-5");
    session.commit("subtotal");
    expect(session.getTyping("subtotal")?.problem).toBe("negative");
    expect(session.forget("total")).toBe(true);
    expect([server.saves, session.getSnapshot().document.fields.total]).toEqual([0, 200]);
  });

  it("repeats a save after a short failure, and stops with the edit kept", async () => {
    const { server, session, api } = makeServer(makeDocument());
    server.failures = [new ApiError("NETWORK_ERROR"), new ApiError("SERVICE_UNAVAILABLE")];
    session.set("total", { value: 1 });
    expect(await session.flush()).toBe(true);
    expect(api.wait).toHaveBeenCalledTimes(2);

    server.failures = Array.from({ length: 4 }, () => new ApiError("NETWORK_ERROR"));
    session.set("total", { value: 2 });
    expect(await session.flush()).toBe(false);
    expect(session.getSnapshot()).toMatchObject({ save: { kind: "failed" }, document: { fields: { total: 2 } } });
    expect(session.hasUnsaved()).toBe(true);
    expect(await session.flush()).toBe(true);
    expect(server.document.fields.total).toBe(2);
  });

  it("recognises a save whose answer got lost", async () => {
    const { server, session, elsewhere } = makeServer(makeDocument());
    server.beforeSave = async () => {
      server.beforeSave = () => Promise.resolve();
      elsewhere({ fields: { total: { value: 1 } } });
      throw new ApiError("NETWORK_ERROR");
    };
    session.set("total", { value: 1 });
    expect(await session.flush()).toBe(true);
    expect(session.getSnapshot()).toMatchObject({ save: { kind: "saved" }, document: { revision: 2 } });
  });

  it("asks before replacing own values with those from another tab", async () => {
    const { server, session, elsewhere } = makeServer(makeDocument());
    elsewhere({ fields: { total: { value: 7 } } });
    session.set("total", { value: 8 });
    expect(await session.flush()).toBe(false);
    session.set("vendor", { value: "Mine" });
    expect(session.getSnapshot()).toMatchObject({ save: { kind: "conflict", changes: [{ path: "total", from: 7, to: 8 }] }, document: { fields: { total: 8, vendor: "Mine" } } });
    // data from polling must not hide the conflict
    session.sync(server.document);
    expect(session.getSnapshot().document.fields.total).toBe(8);

    session.loadLatest();
    expect(session.getSnapshot()).toMatchObject({ document: { fields: { total: 7 } }, kept: [{ path: "total", to: 8 }] });
    session.reapply(session.getSnapshot().kept[0]!);
    expect(await session.flush()).toBe(true);
    expect(server.document.fields.total).toBe(8);
  });

  it("does not lose a value when the document was closed elsewhere", async () => {
    const { session, elsewhere } = makeServer(makeDocument());
    elsewhere({}, { status: "APPROVED" });
    session.set("total", { value: 8 });
    await session.flush();
    expect(session.getSnapshot().save).toMatchObject({ kind: "conflict", latest: { status: "APPROVED" }, changes: [{ to: 8 }] });
  });

  it("brings a deleted line back in its place", async () => {
    const document = makeDocument();
    const { server, session } = makeServer(document);
    session.deleteLine(document.lineItems[0]!.id);
    expect(session.getSnapshot().deleted).toMatchObject({ index: 0 });
    session.undoDelete();
    await session.flush();
    expect(server.document.lineItems.map(({ description }) => description)).toEqual(["Kopi", "Teh"]);
    expect(session.getSnapshot().deleted).toBeNull();
  });

  it("puts text together from several words, and refuses a word of the wrong kind", async () => {
    const { session } = makeServer(makeDocument());
    const words = ["TOKO", "MAJU", "Rp", "1.500", "03/04/2026", "5", "Des", "2026"].map((text, id) => ({ id, text, x: 0, y: 0, w: 1, h: 1 }));
    const pick = (path: string, at: number) => session.pick(path, words[at]!, words);
    session.activate("vendor");
    expect([pick("vendor", 0), pick("vendor", 1)]).toEqual([null, null]);
    expect(session.getSnapshot().document).toMatchObject({ fields: { vendor: "TOKO MAJU" }, sources: { vendor: { wordIds: [0, 1] } } });
    expect(pick("total", 0)).toBe("amount");
    expect([pick("total", 3), pick("currency", 2)]).toEqual([null, null]);
    expect(pick("issueDate", 4)).toBe("twoDates");
    expect(pick("dueDate", 6)).toBeNull();
    expect(session.getSnapshot().document).toMatchObject({ fields: { total: 150_000, dueDate: "2026-12-05" }, sources: { dueDate: { wordIds: [5, 6, 7] } } });
    session.activate("vendor");
    pick("vendor", 1);
    expect(session.getSnapshot().document.fields.vendor).toBe("MAJU");
  });

  it("takes newer data only when nothing is waiting", () => {
    const document = makeDocument();
    const { session } = makeServer(document);
    session.sync({ ...document, revision: 0, originalFilename: "old" });
    expect(session.getSnapshot().document.originalFilename).toBe("a.pdf");
    session.sync({ ...document, revision: 2, originalFilename: "new" });
    expect(session.getSnapshot().document.originalFilename).toBe("new");
  });
});

describe("mergeEdits", () => {
  it("keeps earlier edits of lines that are still in the list", () => {
    const merged = mergeEdits({ lineItems: [{ id: "a", quantity: { value: "1" } }, { id: "b", quantity: { value: "2" } }] }, { lineItems: [{ id: "b", description: { value: "x" } }] });
    expect(merged.lineItems).toEqual([{ id: "b", quantity: { value: "2" }, description: { value: "x" } }]);
  });
});
