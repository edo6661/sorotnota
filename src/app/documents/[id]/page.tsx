import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ReviewView } from "@/features/review/components/review-view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("document"))("title") };
}

export default async function DocumentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ReviewView id={id} />;
}
