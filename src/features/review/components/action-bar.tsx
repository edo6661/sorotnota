"use client";

import { useTranslations } from "next-intl";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { useErrorText } from "@/features/documents/components/error-text";
import { useExport } from "@/features/export/export-menu";
import { toApiError, type ApiError } from "@/lib/api-client";
import type { Change } from "@/shared/correct";
import type { DocumentDetail } from "@/shared/documents";
import type { Flag } from "@/shared/validation";
import type { Decision, ReviewSession, Snapshot } from "../session";
import { isValue } from "../session";
import { useFieldLabel } from "../use-field-label";
import { useValueText } from "../use-value-text";
import { LevelIcon, useFlagText } from "./field-message";

export type Panel = { kind: "warnings"; flags: Flag[] } | { kind: "reject" } | { kind: "decided" } | null;
type Props = {
  session: ReviewSession;
  snapshot: Snapshot;
  panel: Panel;
  busy: Decision | null;
  error: ApiError | null;
  nextId: string | null;
  onApprove: () => void;
  onConfirm: (flags: Flag[]) => void;
  onDecide: (decision: Decision) => void;
  onPanel: (panel: Panel) => void;
};

export function ActionBar({ session, snapshot, panel, busy, error, nextId, onApprove, onConfirm, onDecide, onPanel }: Props) {
  const t = useTranslations("action");
  const errorText = useErrorText();
  const { document, save, kept } = snapshot;
  const focus = useRef<HTMLDivElement>(null);
  const kind = panel?.kind ?? null;
  const exporting = useExport([document.id]);
  const problem = error ?? (exporting.error ? toApiError(exporting.error) : null);

  // every panel starts at its safest useful button
  useEffect(() => {
    if (kind) focus.current?.querySelector<HTMLElement>("[data-first]")?.focus();
  }, [kind]);

  const closed = document.status !== "NEEDS_REVIEW";
  return (
    <div ref={focus} className="border-t bg-panel px-4 py-3">
      {problem ? (
        <p role="alert" className="mb-2 text-stop">
          {problem.code === "INVALID_STATUS" ? t("statusChanged") : errorText(problem)}
        </p>
      ) : null}
      {kept.length > 0 && !closed ? <Kept session={session} document={document} changes={kept} /> : null}
      {save.kind === "conflict" ? (
        <Conflict session={session} latest={save.latest} changes={save.changes} />
      ) : closed ? (
        <div className="flex flex-wrap items-center justify-end gap-2 max-sm:*:flex-1">
          <p role="status" className="mr-auto max-sm:basis-full">
            {t(document.status === "APPROVED" ? "approved" : "rejected")}
          </p>
          {document.status === "APPROVED" ? (
            <Button pending={exporting.isPending} onClick={() => exporting.mutate("csv")}>
              {t("exportCsv")}
            </Button>
          ) : null}
          <Button variant={kind === "decided" ? "secondary" : "primary"} pending={busy === "reopen"} onClick={() => onDecide("reopen")}>
            {t("reopen")}
          </Button>
          <Link href={nextId ? `/documents/${nextId}` : "/inbox"} data-first className={buttonClass(kind === "decided" ? "primary" : "secondary")}>
            {t(nextId ? "nextDocument" : "backToInbox")}
          </Link>
        </div>
      ) : panel?.kind === "warnings" ? (
        <Warnings document={document} flags={panel.flags} busy={busy === "approve"} onConfirm={() => onConfirm(panel.flags)} onBack={() => onPanel(null)} />
      ) : panel?.kind === "reject" ? (
        <div role="group" aria-label={t("reject")} className="flex flex-wrap items-center justify-end gap-2 max-sm:*:flex-1" onKeyDown={(event) => event.key === "Escape" && onPanel(null)}>
          <p className="mr-auto max-sm:basis-full">{t("rejectQuestion")}</p>
          <Button data-first onClick={() => onPanel(null)}>
            {t("cancel")}
          </Button>
          <Button variant="danger-filled" pending={busy === "reject"} onClick={() => onDecide("reject")}>
            {t("reject")}
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-end gap-2 max-sm:*:flex-1">
          <SaveText save={save} onRetry={() => void session.flush()} />
          <Button pending={busy === "reject"} onClick={() => onPanel({ kind: "reject" })}>
            {t("reject")}
          </Button>
          <Button data-approve variant="primary" pending={busy === "approve"} aria-keyshortcuts="Control+Enter Meta+Enter" onClick={onApprove}>
            {t("approve")}
          </Button>
        </div>
      )}
    </div>
  );
}

function SaveText({ save, onRetry }: { save: Snapshot["save"]; onRetry: () => void }) {
  const t = useTranslations("action");
  const errorText = useErrorText();
  if (save.kind === "failed") {
    return (
      <div role="alert" className="mr-auto flex flex-wrap items-center gap-2 max-sm:basis-full">
        <p className="text-stop">
          {t("notSaved")} {errorText(save.error)}
        </p>
        <Button onClick={onRetry}>{t("retry")}</Button>
      </div>
    );
  }
  return (
    <p role="status" className={save.kind === "retrying" ? "mr-auto text-stop max-sm:basis-full" : "mr-auto text-muted max-sm:basis-full"}>
      {t(save.kind === "saving" ? "saving" : save.kind === "retrying" ? "retrying" : "saved")}
    </p>
  );
}

function Warnings({ document, flags, busy, onConfirm, onBack }: { document: DocumentDetail; flags: Flag[]; busy: boolean; onConfirm: () => void; onBack: () => void }) {
  const t = useTranslations("action");
  const labelOf = useFieldLabel(document);
  const textOf = useFlagText(document);
  return (
    <div role="group" aria-labelledby="warnings-title" onKeyDown={(event) => event.key === "Escape" && onBack()}>
      <h2 id="warnings-title" className="type-title">
        {t("warningsTitle", { count: flags.length })}
      </h2>
      <ul id="warnings-list" className="my-2 flex max-h-48 flex-col gap-1.5 overflow-y-auto">
        {flags.map((flag) => (
          <li key={`${flag.code}-${flag.path}`} className="flex gap-1.5">
            <span className="text-warn">
              <LevelIcon level="WARNING" />
            </span>
            <span className="min-w-0 wrap-anywhere">
              {flag.path ? <span className="font-[620]">{labelOf(flag.path)}: </span> : null}
              {textOf(flag)}
            </span>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap justify-end gap-2 max-sm:*:flex-1">
        <Button onClick={onBack}>{t("backToReview")}</Button>
        <Button data-first variant="primary" pending={busy} aria-describedby="warnings-list" onClick={onConfirm}>
          {t("confirmAndApprove", { count: flags.length })}
        </Button>
      </div>
    </div>
  );
}

function ChangeText({ document, change, yours }: { document: DocumentDetail; change: Change; yours: boolean }) {
  const t = useTranslations("action");
  const labelOf = useFieldLabel(document);
  const valueText = useValueText(document.fields.currency);
  if (!isValue(change.from) || !isValue(change.to) || /^lineItems(?:\.[^.]+)?$/.test(change.path)) return <>{t("linesDiffer")}</>;
  const [saved, own] = [valueText(change.path, change.from), valueText(change.path, change.to)];
  return <>{yours ? t("yourValue", { field: labelOf(change.path), value: own }) : t("bothValues", { field: labelOf(change.path), saved, value: own })}</>;
}

function Conflict({ session, latest, changes }: { session: ReviewSession; latest: DocumentDetail; changes: Change[] }) {
  const t = useTranslations("action");
  return (
    <div role="alert">
      <p className="font-[620]">{t(latest.status === "NEEDS_REVIEW" ? "conflict" : "conflictClosed")}</p>
      <ul className="my-2 flex max-h-40 flex-col gap-1 overflow-y-auto">
        {changes.map((change) => (
          <li key={change.path} className="wrap-anywhere">
            <ChangeText document={latest} change={change} yours={false} />
          </li>
        ))}
      </ul>
      <div className="flex justify-end">
        <Button variant="primary" onClick={() => session.loadLatest()}>
          {t("loadLatest")}
        </Button>
      </div>
    </div>
  );
}

function Kept({ session, document, changes }: { session: ReviewSession; document: DocumentDetail; changes: Change[] }) {
  const t = useTranslations("action");
  return (
    <div className="mb-3 border-b pb-3">
      <div className="flex items-center justify-between gap-2">
        <p className="font-[620]">{t("kept")}</p>
        <Button variant="quiet" onClick={() => session.dropKept()}>
          {t("dropKept")}
        </Button>
      </div>
      <ul className="flex max-h-40 flex-col gap-1 overflow-y-auto">
        {changes.map((change) => (
          <li key={change.path} className="flex items-center justify-between gap-2">
            <span className="min-w-0 wrap-anywhere">
              <ChangeText document={document} change={change} yours />
            </span>
            {isValue(change.to) && change.path.split(".").length !== 2 ? <Button onClick={() => session.reapply(change)}>{t("useAgain")}</Button> : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
