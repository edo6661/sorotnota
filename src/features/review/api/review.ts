import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { documentKeys } from "@/features/documents/api/documents";
import { api } from "@/lib/api-client";
import type { DocumentDetail, DocumentList } from "@/shared/documents";
import { ReviewSession } from "../session";

const QUEUE_LIMIT = 100;

export function useReviewSession(document: DocumentDetail): ReviewSession {
  const client = useQueryClient();
  const [session] = useState(() => {
    const path = `/documents/${document.id}`;
    // the inbox and the queue show the same document
    const remember = (saved: DocumentDetail) => {
      client.setQueryData(documentKeys.detail(document.id), saved);
      void client.invalidateQueries({ queryKey: [...documentKeys.all, "list"] });
      return saved;
    };
    return new ReviewSession(document, {
      save: (json) => api<DocumentDetail>(path, { method: "PATCH", json }).then(remember),
      load: () => api<DocumentDetail>(path).then(remember),
      decide: (decision, revision, confirmedWarnings) => api<DocumentDetail>(`${path}/${decision}`, { method: "POST", json: decision === "approve" ? { revision, confirmedWarnings } : { revision } }).then(remember),
      wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    });
  });
  useEffect(() => session.sync(document), [session, document]);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (session.hasUnsaved()) event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [session]);
  return session;
}

// ids of the documents that wait for a review, newest first
export function useReviewQueue(): string[] {
  const { data } = useQuery({
    queryKey: [...documentKeys.all, "list", "queue"],
    queryFn: ({ signal }) => api<DocumentList>(`/documents?status=NEEDS_REVIEW&limit=${QUEUE_LIMIT}`, { signal }),
    select: (list) => list.items.map((item) => item.id),
  });
  return data ?? [];
}
