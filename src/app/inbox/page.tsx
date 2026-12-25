import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { DocumentTableSkeleton } from "@/features/documents/components/document-table";
import { Inbox } from "@/features/documents/components/inbox";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("inbox"))("title") };
}

export default function InboxPage() {
  return (
    <Suspense fallback={<DocumentTableSkeleton />}>
      <Inbox />
    </Suspense>
  );
}
