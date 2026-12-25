import type { PDFDocumentLoadingTask, PDFDocumentProxy } from "pdfjs-dist";
import { useEffect, useState, type RefObject } from "react";
import type { MimeType } from "@/shared/vocabulary";
import type { Size } from "./geometry";

// larger bitmaps cost a lot of memory and are refused by some phones
const MAX_BITMAP_SIDE = 4_096;

async function openPdf(url: string): Promise<PDFDocumentLoadingTask> {
  const { getDocument, GlobalWorkerOptions } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  GlobalWorkerOptions.workerSrc = "/pdfjs/pdf.worker.min.mjs";
  return getDocument({ url, wasmUrl: "/pdfjs/wasm/", standardFontDataUrl: "/pdfjs/standard_fonts/", cMapUrl: "/pdfjs/cmaps/", cMapPacked: true });
}

export type PageFile = { url: string; mimeType: MimeType };
type Loaded = { key: string; size: Size } | { key: string; failed: true };

export function usePdf({ url, mimeType }: PageFile, attempt: number): { pdf: PDFDocumentProxy | null; failed: boolean } {
  const [state, setState] = useState<{ key: string; pdf: PDFDocumentProxy | null }>({ key: "", pdf: null });
  const key = `${url}#${attempt}`;
  useEffect(() => {
    if (mimeType !== "application/pdf") return;
    let stopped = false;
    let task: PDFDocumentLoadingTask | undefined;
    openPdf(url)
      .then((opened) => {
        task = opened;
        // left again before the library was ready
        if (stopped) void opened.destroy();
        return opened.promise;
      })
      .then(
        (pdf) => (stopped ? undefined : setState({ key, pdf })),
        () => (stopped ? undefined : setState({ key, pdf: null })),
      );
    return () => {
      stopped = true;
      void task?.destroy();
    };
  }, [url, mimeType, key]);
  const current = state.key === key;
  return { pdf: current ? state.pdf : null, failed: current && state.pdf === null };
}

// size of one PDF page as displayed, in points
export function usePdfPageSize(pdf: PDFDocumentProxy | null, pageNumber: number): { size: Size | null; failed: boolean } {
  const [loaded, setLoaded] = useState<{ pdf: PDFDocumentProxy; pageNumber: number; size: Size | null } | null>(null);
  useEffect(() => {
    if (!pdf) return;
    let stopped = false;
    pdf.getPage(pageNumber).then(
      (page) => {
        const { width, height } = page.getViewport({ scale: 1 });
        if (!stopped) setLoaded({ pdf, pageNumber, size: { width, height } });
      },
      () => {
        if (!stopped) setLoaded({ pdf, pageNumber, size: null });
      },
    );
    return () => {
      stopped = true;
    };
  }, [pdf, pageNumber]);
  const current = loaded !== null && loaded.pdf === pdf && loaded.pageNumber === pageNumber;
  return { size: current ? loaded.size : null, failed: current && loaded.size === null };
}

// draws the page again whenever the zoom settles; until then CSS stretches the old drawing
export function usePdfDrawing(canvas: RefObject<HTMLCanvasElement | null>, pdf: PDFDocumentProxy | null, pageNumber: number, scale: number | null): Loaded | null {
  const [state, setState] = useState<Loaded | null>(null);
  const key = `${pageNumber}`;
  useEffect(() => {
    if (!pdf || scale === null) return;
    let stopped = false;
    let cancel = () => {};
    const timer = setTimeout(async () => {
      try {
        const page = await pdf.getPage(pageNumber);
        const target = canvas.current;
        if (stopped || !target) return;
        const base = page.getViewport({ scale: 1 });
        const density = Math.min(scale * window.devicePixelRatio, MAX_BITMAP_SIDE / Math.max(base.width, base.height));
        const viewport = page.getViewport({ scale: density });
        // drawn elsewhere first, so the visible page never flashes white
        const buffer = document.createElement("canvas");
        buffer.width = Math.ceil(viewport.width);
        buffer.height = Math.ceil(viewport.height);
        const task = page.render({ canvas: buffer, viewport, background: "#fff" });
        cancel = () => task.cancel();
        await task.promise;
        if (stopped) return;
        target.width = buffer.width;
        target.height = buffer.height;
        target.getContext("2d")?.drawImage(buffer, 0, 0);
        setState({ key, size: { width: base.width, height: base.height } });
      } catch {
        if (!stopped) setState({ key, failed: true });
      }
    }, 80);
    return () => {
      stopped = true;
      clearTimeout(timer);
      cancel();
    };
  }, [canvas, pdf, pageNumber, scale, key]);
  return state?.key === key ? state : null;
}
