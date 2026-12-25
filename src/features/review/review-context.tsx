"use client";

import { createContext, useContext, useSyncExternalStore } from "react";
import type { ReviewSession, Typing } from "./session";

export type ReviewContextValue = {
  session: ReviewSession;
  // from a field with Enter; the last one leads to the decision
  goNext: (path: string) => void;
  showSource: (path: string) => void;
};
export const ReviewContext = createContext<ReviewContextValue | null>(null);

export function useReview(): ReviewContextValue {
  const value = useContext(ReviewContext);
  if (!value) throw new Error("useReview needs a ReviewContext");
  return value;
}

// only the field with this path renders again while someone types in it
export function useTyping(path: string): Typing | undefined {
  const { session } = useReview();
  return useSyncExternalStore(session.subscribe, () => session.getTyping(path), () => undefined);
}

// subscribing to one answer keeps 800 cells quiet while the focus moves
export function useIsActive(path: string): boolean {
  const { session } = useReview();
  return useSyncExternalStore(session.subscribe, () => session.getActive() === path, () => false);
}

export const messageId = (path: string) => `message-${path}`;

export function focusField(path: string): boolean {
  const element = document.querySelector<HTMLElement>(`[data-field="${CSS.escape(path)}"]`);
  element?.focus();
  element?.scrollIntoView({ block: "nearest" });
  return element !== null;
}
