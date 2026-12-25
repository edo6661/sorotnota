"use client";

import { ChevronLeft, ChevronRight, Keyboard } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { flushSync } from "react-dom";
import { Button } from "@/components/ui/button";
import { useShortcutHelp } from "@/features/shell/shortcut-help";
import { toApiError, type ApiError } from "@/lib/api-client";
import { cn } from "@/lib/cn";
import type { DocumentDetail } from "@/shared/documents";
import type { Word } from "@/shared/extraction";
import type { Flag } from "@/shared/validation";
import { sourceAt } from "../active-source";
import { useDocumentPages } from "../api/pages";
import { useReviewQueue, useReviewSession } from "../api/review";
import { fieldOrder, flagStops, kindOf, nextStop } from "../fields";
import { focusField, ReviewContext, type ReviewContextValue } from "../review-context";
import type { Decision } from "../session";
import { useFieldLabel } from "../use-field-label";
import { DocumentViewer } from "../viewer/document-viewer";
import { ActionBar, type Panel } from "./action-bar";
import { fileOf, ReviewBar, SPLIT } from "./review-bar";
import { ReviewForm } from "./review-form";

const TABS = ["document", "data"] as const;
type Tab = (typeof TABS)[number];
const ICON = { size: 16, strokeWidth: 1.75 } as const;

export function Review({ document }: { document: DocumentDetail }) {
  const t = useTranslations("review");
  const problemText = useTranslations("problem");
  const session = useReviewSession(document);
  const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot, session.getSnapshot);
  const active = useSyncExternalStore(session.subscribe, session.getActive, session.getActive);
  const labelOf = useFieldLabel(snapshot.document);
  const pages = useDocumentPages(document.id, true);
  const queue = useReviewQueue();
  const openHelp = useShortcutHelp();
  const region = useRef<HTMLDivElement>(null);
  // only narrow screens show one part at a time
  const [tab, setTab] = useState<Tab>("data");
  const [panel, setPanel] = useState<Panel>(null);
  const [busy, setBusy] = useState<Decision | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [notice, setNotice] = useState("");
  const [refused, setRefused] = useState<{ path: string; text: string } | null>(null);
  const [nextAfterDecision, setNextAfterDecision] = useState<string | null>(null);

  const current = snapshot.document;
  const editable = current.status === "NEEDS_REVIEW";
  const stops = useMemo(() => (editable ? flagStops(snapshot.flags, current.lineItems) : []), [editable, snapshot.flags, current.lineItems]);
  const position = queue.indexOf(document.id);
  const following = queue[position + 1] ?? queue.find((id) => id !== document.id) ?? null;

  function openField(path: string) {
    // a field can only take the focus once its tab is visible
    flushSync(() => {
      setTab("data");
      setPanel(null);
    });
    focusField(path);
  }
  function goToFlag(direction: 1 | -1) {
    const stop = nextStop(stops, active, direction);
    if (stop) openField(stop);
  }
  function requireValues(paths: string[]) {
    setNotice(t("requiredMissing", { count: paths.length }));
    if (paths[0]) openField(paths[0]);
  }

  async function decide(decision: Decision, confirmed: Flag[] = []) {
    setBusy(decision);
    setError(null);
    setNextAfterDecision(following === document.id ? null : following);
    try {
      await session.decide(decision, confirmed.map(({ code, path }) => ({ code, path })));
      setPanel(decision === "reopen" ? null : { kind: "decided" });
      setNotice(t(`done.${decision}`));
      if (decision === "reopen") requestAnimationFrame(() => focusField("vendor"));
    } catch (caught) {
      const failure = toApiError(caught);
      const flags = session.getSnapshot().flags;
      if (failure.code === "WARNINGS_NOT_CONFIRMED" && flags.length > 0) {
        setNotice(t("warningsChanged"));
        setPanel({ kind: "warnings", flags });
      } else if (failure.code === "REQUIRED_FIELDS_MISSING") {
        requireValues(flagStops(flags.filter((flag) => flag.level === "BLOCKING"), current.lineItems));
      } else {
        setPanel(null);
        setError(failure);
      }
    } finally {
      setBusy(null);
    }
  }

  async function approve() {
    if (!editable || busy) return;
    setError(null);
    if (active) session.commit(active);
    const problem = session.firstProblem();
    if (problem) return openField(problem);
    setBusy("approve");
    const saved = await session.flush();
    setBusy(null);
    if (!saved) return;
    const { flags, document: latest } = session.getSnapshot();
    const blocking = flags.filter((flag) => flag.level === "BLOCKING");
    if (blocking.length > 0) return requireValues(flagStops(blocking, latest.lineItems));
    if (flags.length > 0) {
      setTab("data");
      return setPanel({ kind: "warnings", flags });
    }
    await decide("approve");
  }

  function switchPart() {
    if (region.current?.contains(window.document.activeElement)) {
      openField(active ?? "vendor");
    } else {
      flushSync(() => setTab("document"));
      region.current?.focus();
    }
  }

  const onShortcut = useEffectEvent((event: globalThis.KeyboardEvent) => {
    if (event.isComposing || event.altKey || window.document.querySelector("dialog[open]")) return;
    const control = event.ctrlKey || event.metaKey;
    if (event.key === "F8" && !control) goToFlag(event.shiftKey ? -1 : 1);
    else if (event.ctrlKey && (event.key === ";" || event.key === ":")) goToFlag(event.shiftKey ? -1 : 1);
    else if (event.key === "F2" && !control && !event.shiftKey) switchPart();
    else if (event.key === "Enter" && control && !event.shiftKey && editable) {
      // with the confirm panel open the focused button is the way on
      if (!event.repeat && !panel) void approve();
    } else return;
    event.preventDefault();
  });
  useEffect(() => {
    window.addEventListener("keydown", onShortcut);
    return () => window.removeEventListener("keydown", onShortcut);
  }, []);

  const focusFirst = useEffectEvent(() => {
    // on touch screens this would open the keyboard over the document
    if (editable && window.matchMedia("(pointer: fine)").matches) focusField(stops[0] ?? "vendor");
  });
  useEffect(() => focusFirst(), []);

  const context: ReviewContextValue = useMemo(
    () => ({
      session,
      goNext(path) {
        const order = fieldOrder(session.getSnapshot().document.lineItems);
        for (const next of order.slice(order.indexOf(path) + 1)) if (focusField(next)) return;
        window.document.querySelector<HTMLElement>("[data-approve]")?.focus();
      },
      showSource(path) {
        session.activate(path);
        setTab("document");
      },
    }),
    [session],
  );

  const source = active === null ? null : { key: active, label: labelOf(active), wordIds: sourceAt(current, active)?.wordIds ?? [] };
  const picker =
    editable && active !== null && kindOf(active) !== "boolean"
      ? {
          hint: (word: Word) => t("useWord", { value: word.text, field: labelOf(active) }),
          onPick(word: Word) {
            const words = pages.data?.find((page) => page.words.some((item) => item.id === word.id))?.words ?? [];
            const problem = session.pick(active, word, words);
            setRefused(problem ? { path: active, text: problemText(problem, { text: word.text }) } : null);
          },
        }
      : undefined;

  function onTabKey(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const next = tab === "data" ? "document" : "data";
    setTab(next);
    window.document.getElementById(`tab-${next}`)?.focus();
  }

  return (
    <ReviewContext value={context}>
      <ReviewBar document={current}>
        {editable ? (
          <div className="flex items-center gap-1">
            <span className="mr-1 whitespace-nowrap">{t("flags", { count: snapshot.flags.length })}</span>
            <Button variant="quiet" className="px-2" disabled={stops.length === 0} aria-keyshortcuts="Shift+F8" aria-label={t("previousFlag")} onClick={() => goToFlag(-1)}>
              {t("previous")}
            </Button>
            <Button variant="quiet" className="px-2" disabled={stops.length === 0} aria-keyshortcuts="F8" aria-label={t("nextFlag")} onClick={() => goToFlag(1)}>
              {t("next")}
            </Button>
          </div>
        ) : null}
        <div className="ml-auto flex items-center gap-1">
          <Button variant="quiet" className="px-2 pointer-coarse:hidden" aria-keyshortcuts="Control+/" onClick={openHelp}>
            <Keyboard aria-hidden {...ICON} />
            {t("shortcuts")}
          </Button>
          {position >= 0 && queue.length > 1 ? (
            <nav aria-label={t("queue")} className="flex items-center gap-1">
              <QueueLink id={queue[position - 1]} label={t("previousDocument")}>
                <ChevronLeft aria-hidden {...ICON} />
              </QueueLink>
              <span className="type-value whitespace-nowrap">{t("position", { index: position + 1, count: queue.length })}</span>
              <QueueLink id={queue[position + 1]} label={t("nextDocument")}>
                <ChevronRight aria-hidden {...ICON} />
              </QueueLink>
            </nav>
          ) : null}
        </div>
      </ReviewBar>
      <p role="status" className="sr-only">
        {notice}
      </p>
      <div role="tablist" aria-label={t("parts")} className="flex border-b bg-panel lg:hidden">
        {TABS.map((name) => (
          <button
            key={name}
            id={`tab-${name}`}
            type="button"
            role="tab"
            aria-selected={tab === name}
            aria-controls={`panel-${name}`}
            tabIndex={tab === name ? 0 : -1}
            onClick={() => setTab(name)}
            onKeyDown={onTabKey}
            className={cn("min-h-11 flex-1 border-b-2 px-4 focus-visible:-outline-offset-2", tab === name ? "border-ink font-[620]" : "border-transparent text-muted")}
          >
            {name === "data" && editable && snapshot.flags.length > 0 ? t("dataWithFlags", { count: snapshot.flags.length }) : t(name)}
          </button>
        ))}
      </div>
      <div className={cn(SPLIT, "flex flex-col")}>
        <div id="panel-document" role="tabpanel" aria-labelledby="tab-document" className={cn("flex min-h-0 min-w-0 flex-col max-lg:flex-1", tab !== "document" && "max-lg:hidden")}>
          {source ? (
            <button type="button" onClick={() => openField(source.key)} className="flex min-h-11 items-center gap-1 border-b bg-panel px-3 text-left lg:hidden">
              <ChevronLeft aria-hidden {...ICON} className="shrink-0" />
              {t("backTo", { field: source.label })}
            </button>
          ) : null}
          <DocumentViewer {...fileOf(document)} pages={pages.data} wordsFailed={pages.isError} source={source} picker={picker} refused={refused?.path === active ? refused.text : null} regionRef={region} className="flex-1" />
        </div>
        <div id="panel-data" role="tabpanel" aria-labelledby="tab-data" className={cn("flex min-h-0 min-w-0 flex-col bg-panel max-lg:flex-1 lg:border-l", tab !== "data" && "max-lg:hidden")}>
          <ReviewForm
            snapshot={snapshot}
            active={active}
            onActivate={(path) => session.activate(path)}
            onShowSource={context.showSource}
            actions={
              <ActionBar
                session={session}
                snapshot={snapshot}
                panel={panel}
                busy={busy}
                error={error}
                nextId={panel?.kind === "decided" ? nextAfterDecision : following}
                onApprove={() => void approve()}
                onConfirm={(flags) => void decide("approve", flags)}
                onDecide={(decision) => void decide(decision)}
                onPanel={setPanel}
              />
            }
          />
        </div>
      </div>
    </ReviewContext>
  );
}

function QueueLink({ id, label, children }: { id: string | undefined; label: string; children: React.ReactNode }) {
  const shape = "inline-flex size-8 items-center justify-center rounded-control pointer-coarse:size-11";
  if (!id) return <span aria-hidden className={cn(shape, "text-muted opacity-50")}>{children}</span>;
  return (
    <Link href={`/documents/${id}`} aria-label={label} className={cn(shape, "hover:bg-desk")}>
      {children}
    </Link>
  );
}
