"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { ToastProvider } from "@/components/ui/toast";
import { UploadProvider } from "@/features/documents/upload-context";
import { onWorkspaceRenewed } from "@/features/workspace/workspace-client";
import { ApiError } from "@/lib/api-client";
import { ShortcutHelp } from "./shortcut-help";

const RETRYABLE = new Set(["NETWORK_ERROR", "SERVICE_UNAVAILABLE", "INTERNAL_ERROR"]);

export function Providers({ children }: { children: ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { staleTime: 2_000, retry: (count, error) => count < 2 && error instanceof ApiError && RETRYABLE.has(error.code) },
          mutations: { retry: false },
        },
      }),
  );
  // a renewed workspace is empty, so cached data of the old one must go, in every tab
  useEffect(() => onWorkspaceRenewed(() => void client.resetQueries()), [client]);
  return (
    <QueryClientProvider client={client}>
      <ToastProvider>
        <ShortcutHelp>
          <UploadProvider>{children}</UploadProvider>
        </ShortcutHelp>
      </ToastProvider>
    </QueryClientProvider>
  );
}
