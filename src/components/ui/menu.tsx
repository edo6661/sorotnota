"use client";

import * as Dropdown from "@radix-ui/react-dropdown-menu";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export function Menu({ trigger, children }: { trigger: ReactNode; children: ReactNode }) {
  return (
    <Dropdown.Root modal={false}>
      <Dropdown.Trigger asChild>{trigger}</Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content align="end" sideOffset={4} collisionPadding={8} className="z-40 max-w-[calc(100vw-1rem)] min-w-44 animate-fade rounded-overlay border border-overlay-line bg-panel p-1 text-ink shadow-overlay">
          {children}
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  );
}

type ItemProps = { children: ReactNode; onSelect?: () => void; asChild?: boolean; danger?: boolean; disabled?: boolean };

export function MenuItem({ children, onSelect, asChild, danger, disabled }: ItemProps) {
  return (
    <Dropdown.Item
      asChild={asChild}
      disabled={disabled}
      onSelect={onSelect}
      className={cn(
        "type-body flex min-h-8 items-center gap-2 rounded-control px-2.5 data-disabled:text-muted data-highlighted:bg-desk data-highlighted:outline-2 data-highlighted:-outline-offset-2 data-highlighted:outline-ink pointer-coarse:min-h-11",
        danger && "text-stop",
      )}
    >
      {children}
    </Dropdown.Item>
  );
}

export function MenuNote({ children }: { children: ReactNode }) {
  return <Dropdown.Label className="type-label max-w-64 px-2.5 py-1.5 text-muted">{children}</Dropdown.Label>;
}
