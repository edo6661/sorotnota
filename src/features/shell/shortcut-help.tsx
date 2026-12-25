"use client";

import { useTranslations } from "next-intl";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Dialog } from "@/components/ui/dialog";

const GROUPS = {
  fields: [
    [["Tab", "Shift+Tab"], "move"],
    [["Enter"], "saveNext"],
    [["Esc"], "restore"],
    [["↑", "↓"], "lines"],
  ],
  review: [
    [["F8", "Shift+F8"], "flags"],
    [["Ctrl+;", "Ctrl+Shift+;"], "flags"],
    [["F2"], "switchPart"],
    [["Ctrl+Enter", "⌘+Enter"], "approve"],
    [["Ctrl+/"], "help"],
  ],
  document: [
    [["+", "-", "0"], "zoom"],
    [["R"], "rotate"],
    [["←", "→", "↑", "↓"], "pan"],
    [["PageUp", "PageDown"], "pages"],
  ],
} as const;
const NAMES = ["fields", "review", "document"] as const;

const HelpContext = createContext<() => void>(() => {});
export const useShortcutHelp = () => useContext(HelpContext);

export function ShortcutHelp({ children }: { children: ReactNode }) {
  const t = useTranslations("shortcuts");
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "/" || !event.ctrlKey || event.altKey || event.isComposing || document.querySelector("dialog[open]")) return;
      event.preventDefault();
      setOpen(true);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
  return (
    <HelpContext value={() => setOpen(true)}>
      {children}
      <Dialog open={open} onClose={() => setOpen(false)} title={t("title")} closeLabel={t("close")}>
        <div className="flex flex-col gap-5">
          {NAMES.map((name) => (
            <section key={name} aria-label={t(`group.${name}`)}>
              <h3 className="mb-1 font-[620]">{t(`group.${name}`)}</h3>
              <dl className="flex flex-col gap-1">
                {GROUPS[name].map(([keys, action]) => (
                  <div key={keys.join()} className="grid grid-cols-[11rem_minmax(0,1fr)] gap-3">
                    <dt className="flex flex-wrap gap-1">
                      {keys.map((key) => (
                        <kbd key={key} className="type-label h-6 rounded-control border border-control px-1.5 font-sans">
                          {key}
                        </kbd>
                      ))}
                    </dt>
                    <dd>{t(`action.${action}`)}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </Dialog>
    </HelpContext>
  );
}
