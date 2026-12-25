"use client";

import { ChevronLeft, ChevronRight, Minus, Plus, RotateCw, Scan } from "lucide-react";
import { useTranslations } from "next-intl";
import Image from "next/image";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentProps, type KeyboardEvent, type PointerEvent, type RefObject } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import type { DocumentPage } from "@/shared/documents";
import type { Word } from "@/shared/extraction";
import type { MimeType } from "@/shared/vocabulary";
import { boundsOf, clampScale, fitScale, mergeWords, nextRotation, revealOffset, rotateBox, STEP, turnedSize, unrotatePoint, wordAt, type Rotation, type Size } from "./geometry";
import { usePdf, usePdfDrawing, usePdfPageSize } from "./use-page-image";

export type ActiveSource = { key: string; label: string; wordIds: number[] };
// offered while a field is active; `hint` is the tooltip for one word
export type WordPicker = { hint: (word: Word) => string; onPick: (word: Word) => void };

type Props = {
  fileUrl: string;
  mimeType: MimeType;
  pageCount: number;
  pages: DocumentPage[] | undefined;
  wordsFailed: boolean;
  // undefined while there are no values to show, null while no field is chosen
  source?: ActiveSource | null;
  picker?: WordPicker;
  // why the last clicked word could not be used
  refused?: string | null;
  regionRef: RefObject<HTMLDivElement | null>;
  className?: string;
};

const PAN = 60;
const CLICK_DISTANCE = 4;
const percent = (value: number) => `${value / 100}%`;

export function DocumentViewer({ fileUrl, mimeType, pageCount, pages, wordsFailed, source, picker, refused, regionRef, className }: Props) {
  const t = useTranslations("viewer");
  const [attempt, setAttempt] = useState(0);
  const [pageNumber, setPageNumber] = useState(1);
  const [zoom, setZoom] = useState<number | null>(null);
  const [rotation, setRotation] = useState<Rotation>(0);
  const [view, setView] = useState<Size>({ width: 0, height: 0 });
  const [imageSize, setImageSize] = useState<Size | null>(null);
  const [imageFailed, setImageFailed] = useState(false);
  const [hovered, setHovered] = useState<Word | null>(null);
  // touch screens have no hover, so a tapped word is offered first
  const [offered, setOffered] = useState<{ word: Word; sourceKey: string } | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const press = useRef<{ x: number; y: number; left: number; top: number; moved: boolean } | null>(null);

  const sourcePage = source && pages ? (pages.find((page) => page.words.some((word) => word.id === source.wordIds[0]))?.pageNumber ?? null) : null;
  // a new active source opens its page; turning pages by hand afterwards is respected
  const sourceKey = `${source?.key ?? ""}:${source?.wordIds.join(",") ?? ""}:${sourcePage ?? ""}`;
  const [seenSource, setSeenSource] = useState(sourceKey);
  if (sourceKey !== seenSource) {
    setSeenSource(sourceKey);
    if (sourcePage !== null) setPageNumber(sourcePage);
  }

  const isPdf = mimeType === "application/pdf";
  const { pdf, failed: pdfFailed } = usePdf({ url: fileUrl, mimeType }, attempt);
  const pdfPage = usePdfPageSize(pdf, pageNumber);
  const size = isPdf ? pdfPage.size : imageSize;
  const turned = size && turnedSize(size, rotation);
  // points are printed at 96 / 72 pixels, photos at their own pixels
  const natural = isPdf ? 96 / 72 : 1;
  const scale = size && turned ? clampScale(zoom ?? fitScale(turned, view), size) : null;
  const sheetWidth = turned && scale ? turned.width * scale : 0;
  const sheetHeight = turned && scale ? turned.height * scale : 0;
  const drawing = usePdfDrawing(canvas, pdf, pageNumber, scale);
  const failed = isPdf ? pdfFailed || pdfPage.failed || (drawing !== null && "failed" in drawing) : imageFailed;

  const offer = offered && offered.sourceKey === source?.key ? offered.word : null;
  const outlined = offer ?? hovered;

  const words = useMemo(() => pages?.find((page) => page.pageNumber === pageNumber)?.words ?? [], [pages, pageNumber]);
  const marks = useMemo(() => {
    const ids = new Set(source?.wordIds);
    const found = words.filter((word) => ids.has(word.id));
    return size && found.length > 0 ? mergeWords(found, size.width / size.height) : [];
  }, [source, words, size]);

  useLayoutEffect(() => {
    const region = regionRef.current;
    if (!region) return;
    const observer = new ResizeObserver(() => setView({ width: region.clientWidth, height: region.clientHeight }));
    observer.observe(region);
    return () => observer.disconnect();
  }, [regionRef]);

  // a new source, page, or zoom may put the mark outside the view
  useEffect(() => {
    const region = regionRef.current;
    const bounds = boundsOf(marks.map((mark) => rotateBox(mark, rotation)));
    if (!region || sheetWidth === 0 || !bounds || view.width === 0) return;
    const [left, top] = [Math.max(0, (region.scrollWidth - sheetWidth) / 2), Math.max(0, (region.scrollHeight - sheetHeight) / 2)];
    region.scrollTo({
      left: revealOffset(region.scrollLeft, region.clientWidth, left + (bounds.x / 10_000) * sheetWidth, left + ((bounds.x + bounds.w) / 10_000) * sheetWidth),
      top: revealOffset(region.scrollTop, region.clientHeight, top + (bounds.y / 10_000) * sheetHeight, top + ((bounds.y + bounds.h) / 10_000) * sheetHeight),
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
  }, [regionRef, marks, rotation, sheetWidth, sheetHeight, view.width]);

  const zoomBy = useCallback((factor: number) => size && scale && setZoom(clampScale(scale * factor, size)), [size, scale]);
  const goTo = useCallback((next: number) => setPageNumber(Math.min(pageCount, Math.max(1, next))), [pageCount]);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.ctrlKey || event.metaKey || event.altKey || event.nativeEvent.isComposing) return;
    const region = event.currentTarget;
    const actions: Record<string, () => void> = {
      "+": () => zoomBy(STEP),
      "=": () => zoomBy(STEP),
      "-": () => zoomBy(1 / STEP),
      "0": () => setZoom(null),
      r: () => setRotation(nextRotation),
      R: () => setRotation(nextRotation),
      PageDown: () => goTo(pageNumber + 1),
      PageUp: () => goTo(pageNumber - 1),
      ArrowLeft: () => region.scrollBy({ left: -PAN }),
      ArrowRight: () => region.scrollBy({ left: PAN }),
      ArrowUp: () => region.scrollBy({ top: -PAN }),
      ArrowDown: () => region.scrollBy({ top: PAN }),
    };
    const action = actions[event.key];
    if (!action) return;
    event.preventDefault();
    action();
  }

  function wordUnder(event: PointerEvent<HTMLDivElement>): Word | null {
    const sheet = event.currentTarget.querySelector("[data-sheet]");
    if (!sheet || !picker) return null;
    const rect = sheet.getBoundingClientRect();
    const point = { x: ((event.clientX - rect.left) / rect.width) * 10_000, y: ((event.clientY - rect.top) / rect.height) * 10_000 };
    return wordAt(words, unrotatePoint(point, rotation));
  }

  return (
    <section aria-label={t("label")} className={cn("flex min-h-0 min-w-0 flex-col bg-well", className)}>
      <div className="flex min-h-10 flex-wrap items-center gap-1 border-b bg-panel px-2 py-1">
        <Tool label={t("zoomOut")} shortcut="-" onClick={() => zoomBy(1 / STEP)} disabled={!scale}>
          <Minus aria-hidden size={16} strokeWidth={1.75} />
        </Tool>
        <span className="type-value w-12 text-center" aria-live="off">
          {scale ? `${Math.round((scale / natural) * 100)}%` : ""}
        </span>
        <Tool label={t("zoomIn")} shortcut="+" onClick={() => zoomBy(STEP)} disabled={!scale}>
          <Plus aria-hidden size={16} strokeWidth={1.75} />
        </Tool>
        <Tool label={t("fit")} shortcut="0" onClick={() => setZoom(null)} disabled={!scale}>
          <Scan aria-hidden size={16} strokeWidth={1.75} />
          <span className="max-sm:sr-only">{t("fit")}</span>
        </Tool>
        <Tool label={t("rotate")} shortcut="R" onClick={() => setRotation(nextRotation)} disabled={!scale}>
          <RotateCw aria-hidden size={16} strokeWidth={1.75} />
          <span className="max-sm:sr-only">{t("rotate")}</span>
        </Tool>
        {pageCount > 1 ? (
          <div className="ml-auto flex items-center gap-1">
            <Tool label={t("previousPage")} shortcut="PageUp" onClick={() => goTo(pageNumber - 1)} disabled={pageNumber === 1}>
              <ChevronLeft aria-hidden size={16} strokeWidth={1.75} />
            </Tool>
            <span className="type-value whitespace-nowrap">{t("page", { page: pageNumber, count: pageCount })}</span>
            <Tool label={t("nextPage")} shortcut="PageDown" onClick={() => goTo(pageNumber + 1)} disabled={pageNumber === pageCount}>
              <ChevronRight aria-hidden size={16} strokeWidth={1.75} />
            </Tool>
          </div>
        ) : null}
      </div>

      <div
        ref={regionRef}
        role="group"
        aria-label={t("region")}
        // keyboard zoom, rotation, and panning need focus on the document itself
        tabIndex={0}
        onKeyDown={onKeyDown}
        className={cn("relative grid min-h-0 flex-1 place-items-center overflow-auto focus-visible:-outline-offset-2", hovered ? "cursor-pointer" : "cursor-grab active:cursor-grabbing")}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          // the active field keeps the focus while a word is chosen for it
          if (picker) event.preventDefault();
          press.current = { x: event.clientX, y: event.clientY, left: event.currentTarget.scrollLeft, top: event.currentTarget.scrollTop, moved: false };
        }}
        onPointerMove={(event) => {
          const start = press.current;
          if (start && event.buttons === 1) {
            if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > CLICK_DISTANCE) start.moved = true;
            // touch screens already pan on their own
            if (start.moved && event.pointerType !== "touch") event.currentTarget.scrollTo({ left: start.left - (event.clientX - start.x), top: start.top - (event.clientY - start.y) });
            return;
          }
          if (event.pointerType !== "touch") setHovered(wordUnder(event));
        }}
        onPointerUp={(event) => {
          const start = press.current;
          press.current = null;
          if (!start || start.moved || event.button !== 0) return;
          const word = wordUnder(event);
          if (word && event.pointerType === "touch") setOffered({ word, sourceKey: source?.key ?? "" });
          else if (word) picker?.onPick(word);
        }}
        onPointerCancel={() => (press.current = null)}
        onPointerLeave={() => {
          press.current = null;
          setHovered(null);
        }}
      >
        {failed ? (
          <div role="alert" className="max-w-[44ch] rounded-panel border bg-panel p-4">
            <p>{t("failed")}</p>
            <Button
              className="mt-3"
              onClick={() => {
                setImageFailed(false);
                setAttempt((value) => value + 1);
              }}
            >
              {t("tryAgain")}
            </Button>
          </div>
        ) : (
          <div data-sheet className="relative m-4 shrink-0 bg-paper" style={sheetWidth > 0 ? { width: sheetWidth, height: sheetHeight } : { width: "min(60%, 26rem)", aspectRatio: "1 / 1.414" }}>
            {size && scale ? null : (
              <p role="status" className="absolute inset-x-0 top-1/2 text-center text-source-ink">
                {t("loadingPage", { page: pageNumber })}
              </p>
            )}
            <div
              className="absolute top-1/2 left-1/2"
              style={{ width: size && scale ? size.width * scale : "100%", height: size && scale ? size.height * scale : "100%", transform: `translate(-50%, -50%) rotate(${rotation}deg)` }}
            >
              {isPdf ? (
                <canvas ref={canvas} role="img" aria-label={t("pageImage", { page: pageNumber })} className="absolute inset-0 size-full" />
              ) : (
                // the browser applies the orientation stored in a photo, like the server did for the boxes
                <Image
                  key={attempt}
                  src={fileUrl}
                  alt={t("pageImage", { page: pageNumber })}
                  fill
                  unoptimized
                  loading="eager"
                  draggable={false}
                  className="max-w-none select-none"
                  onLoad={(event) => setImageSize({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })}
                  onError={() => setImageFailed(true)}
                />
              )}
              {marks.map((mark) => (
                <span key={`${sourceKey}-${mark.x}-${mark.y}`} aria-hidden data-source-mark className="pointer-events-none absolute" style={{ left: percent(mark.x), top: percent(mark.y), width: percent(mark.w), height: percent(mark.h) }}>
                  <span className="source-stroke absolute -inset-0.5 bg-source mix-blend-multiply" />
                  <span className="source-stroke absolute -inset-0.5 outline-2 outline-source-edge ring-3 ring-paper" />
                </span>
              ))}
              {outlined && picker ? <span aria-hidden className="pointer-events-none absolute outline-1 outline-source-edge" style={{ left: percent(outlined.x), top: percent(outlined.y), width: percent(outlined.w), height: percent(outlined.h) }} /> : null}
            </div>
            {hovered && picker ? <WordHint word={hovered} rotation={rotation} text={picker.hint(hovered)} /> : null}
          </div>
        )}
      </div>
      {refused ? (
        <p role="alert" className="border-t bg-stop-tint px-3 py-1.5 text-stop">
          {refused}
        </p>
      ) : null}
      {offer && picker ? (
        <div className="flex justify-end gap-2 border-t bg-panel px-3 py-2">
          <Button onClick={() => setOffered(null)}>{t("cancel")}</Button>
          <Button
            variant="primary"
            className="min-w-0 shrink"
            onClick={() => {
              picker.onPick(offer);
              setOffered(null);
            }}
          >
            <span className="truncate">{picker.hint(offer)}</span>
          </Button>
        </div>
      ) : null}
      {source === undefined ? null : <SourceStrip source={source} sourcePage={sourcePage} wordsFailed={wordsFailed} loading={!pages && source !== null && source.wordIds.length > 0} />}
    </section>
  );
}

function Tool({ label, shortcut, className, ...props }: ComponentProps<"button"> & { label: string; shortcut: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-keyshortcuts={shortcut}
      title={label}
      className={cn("inline-flex h-8 min-w-8 items-center justify-center gap-1.5 rounded-control px-2 text-ink hover:bg-desk disabled:text-muted disabled:opacity-60 pointer-coarse:h-11 pointer-coarse:min-w-11", className)}
      {...props}
    />
  );
}

function WordHint({ word, rotation, text }: { word: Word; rotation: Rotation; text: string }) {
  const box = rotateBox(word, rotation);
  return (
    <span aria-hidden className={cn("type-label pointer-events-none absolute z-10 max-w-64 truncate rounded-control bg-action px-2 py-1 text-action-ink", box.y > 800 ? "-translate-y-full -mt-1.5" : "mt-1.5")} style={{ left: percent(Math.min(box.x, 7_000)), top: percent(box.y > 800 ? box.y : box.y + box.h) }}>
      {text}
    </span>
  );
}

// words next to the document, so the link never depends on seeing the highlight
function SourceStrip({ source, sourcePage, wordsFailed, loading }: { source: ActiveSource | null; sourcePage: number | null; wordsFailed: boolean; loading: boolean }) {
  const t = useTranslations("viewer");
  const text = wordsFailed ? t("highlightsUnavailable") : !source ? t("chooseField") : loading ? t("loadingSource", { field: source.label }) : sourcePage === null ? t("noSource", { field: source.label }) : t("sourceFor", { field: source.label, page: sourcePage });
  const [announced, setAnnounced] = useState("");
  useEffect(() => {
    // only after the focus rests, so moving through fields stays quiet
    const timer = setTimeout(() => setAnnounced(source ? text : ""), 400);
    return () => clearTimeout(timer);
  }, [source, text]);
  return (
    <p className="flex min-h-9 items-center gap-2 border-t bg-panel px-3 py-1.5">
      {source && sourcePage !== null && !wordsFailed ? <span aria-hidden className="size-3 shrink-0 bg-source outline-1 outline-source-edge" /> : null}
      {text}
      <span role="status" className="sr-only">
        {announced}
      </span>
    </p>
  );
}
