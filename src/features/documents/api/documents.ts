import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { workspaceClient } from "@/features/workspace/workspace-client";
import { api } from "@/lib/api-client";
import type { DocumentDetail, DocumentList, Quota, UploadResult } from "@/shared/documents";
import type { DocumentStatus } from "@/shared/vocabulary";

const POLL_MS = 2_000;

export const documentKeys = {
  all: ["documents"] as const,
  list: (filter: ListFilter) => ["documents", "list", filter] as const,
  detail: (id: string) => ["documents", "detail", id] as const,
  quota: ["quota"] as const,
};

export type ListFilter = { status: DocumentStatus | null; cursor: string | null };

const isMoving = (status: DocumentStatus) => status === "QUEUED" || status === "PROCESSING";

export function useDocuments(filter: ListFilter) {
  return useQuery({
    queryKey: documentKeys.list(filter),
    queryFn: ({ signal }) => {
      const query = new URLSearchParams();
      if (filter.status) query.set("status", filter.status);
      if (filter.cursor) query.set("cursor", filter.cursor);
      return api<DocumentList>(`/documents?${query}`, { signal });
    },
    placeholderData: keepPreviousData,
    refetchInterval: ({ state }) => (state.data && state.data.counts.QUEUED + state.data.counts.PROCESSING > 0 ? POLL_MS : false),
  });
}

export function useDocument(id: string) {
  return useQuery({
    queryKey: documentKeys.detail(id),
    queryFn: ({ signal }) => api<DocumentDetail>(`/documents/${id}`, { signal }),
    refetchInterval: ({ state }) => (state.data && isMoving(state.data.status) ? POLL_MS : false),
  });
}

export function useQuota() {
  return useQuery({ queryKey: documentKeys.quota, queryFn: ({ signal }) => api<Quota>("/quota", { signal }) });
}

export function uploadDocument(file: File): Promise<UploadResult> {
  return workspaceClient.withWorkspace(() => {
    const body = new FormData();
    body.set("file", file);
    return api<UploadResult>("/documents", { method: "POST", body });
  });
}

export function useOpenSample() {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (sampleKey: string) => workspaceClient.withWorkspace(() => api<UploadResult>("/documents/from-sample", { method: "POST", json: { sampleKey } })),
    // the review page is next, so it does not wait for the list
    onSuccess: () => void refresh(),
  });
}

function useRefresh() {
  const client = useQueryClient();
  return () => Promise.all([client.invalidateQueries({ queryKey: documentKeys.all }), client.invalidateQueries({ queryKey: documentKeys.quota })]);
}

export function useDeleteDocument() {
  const client = useQueryClient();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (id: string) => api<null>(`/documents/${id}`, { method: "DELETE" }),
    onSuccess: async (_, id) => {
      client.removeQueries({ queryKey: documentKeys.detail(id) });
      await refresh();
    },
  });
}

export function useRetryDocument() {
  const refresh = useRefresh();
  return useMutation({ mutationFn: (id: string) => api<DocumentDetail>(`/documents/${id}/retry`, { method: "POST" }), onSettled: refresh });
}
