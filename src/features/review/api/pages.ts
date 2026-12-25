import { useQuery } from "@tanstack/react-query";
import { documentKeys } from "@/features/documents/api/documents";
import { api } from "@/lib/api-client";
import type { DocumentPage } from "@/shared/documents";

// words never change after the extraction, so they are loaded once
export function useDocumentPages(id: string, enabled: boolean) {
  return useQuery({
    queryKey: [...documentKeys.detail(id), "pages"],
    queryFn: ({ signal }) => api<DocumentPage[]>(`/documents/${id}/pages`, { signal }),
    enabled,
    staleTime: Infinity,
  });
}
