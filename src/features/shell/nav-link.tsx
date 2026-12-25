"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export function NavLink({ href, children }: { href: string; children: ReactNode }) {
  const pathname = usePathname();
  const current = pathname === href || pathname.startsWith(`${href}/`);
  return (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      className={cn("-mb-px flex items-center border-b-2 px-2", current ? "border-ink text-ink" : "border-transparent text-muted hover:text-ink")}
    >
      {children}
    </Link>
  );
}
