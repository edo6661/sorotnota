import { cn } from "@/lib/cn";

// invisible for the first 200ms, so a fast response never flickers
export function Skeleton({ className }: { className?: string }) {
  return <span aria-hidden className={cn("block rounded-control bg-line opacity-0 [animation:skeleton-in_1ms_200ms_forwards]", className)} />;
}
