"use client";

import { useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { documentKeys, uploadDocument } from "./api/documents";
import { createUploadQueue, type UploadItem } from "./upload-queue";

type UploadContextValue = {
  items: UploadItem[];
  panelOpen: boolean;
  setPanelOpen: (open: boolean) => void;
  queue: ReturnType<typeof createUploadQueue>;
};

const UploadContext = createContext<UploadContextValue | null>(null);

export function useUploads(): UploadContextValue {
  const value = useContext(UploadContext);
  if (!value) throw new Error("useUploads needs UploadProvider");
  return value;
}

// lives in the shell, so uploads continue while the user opens another page
export function UploadProvider({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const [items, setItems] = useState<UploadItem[]>([]);
  const [panelOpen, setPanelOpen] = useState(false);
  const [queue] = useState(() =>
    createUploadQueue({
      send: uploadDocument,
      onChange: setItems,
      onSaved: () => {
        void client.invalidateQueries({ queryKey: documentKeys.all });
        void client.invalidateQueries({ queryKey: documentKeys.quota });
      },
    }),
  );
  const value = useMemo(() => ({ items, panelOpen, setPanelOpen, queue }), [items, panelOpen, queue]);
  return <UploadContext value={value}>{children}</UploadContext>;
}
