"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Loader2,
  Lock,
  Maximize2,
  Minimize2,
  Moon,
  RotateCcw,
  Sun,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";
import type { LibraryBookDTO } from "@/lib/library";
import { cn, getTodayWIB } from "@/lib/utils";

interface LibraryEbookDialogProps {
  book: LibraryBookDTO | null;
  onOpenChange: (open: boolean) => void;
  canDownload?: boolean;
}

type ReaderTheme = "light" | "sepia" | "dark";

interface PdfDocumentLike {
  numPages: number;
  getPage: (pageNum: number) => Promise<PdfPageLike>;
  destroy: () => Promise<void> | void;
}

interface PdfPageLike {
  getViewport: (params: { scale: number }) => { width: number; height: number };
  render: (params: {
    canvas: HTMLCanvasElement;
    canvasContext: CanvasRenderingContext2D;
    viewport: { width: number; height: number };
  }) => { promise: Promise<void>; cancel: () => void };
}

function drawDynamicWatermark(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  watermarkText: string,
  theme: ReaderTheme
) {
  ctx.save();
  const fontSize = Math.max(12, Math.round(width * 0.022));
  ctx.font = `600 ${fontSize}px system-ui, -apple-system, sans-serif`;
  ctx.fillStyle =
    theme === "dark"
      ? "rgba(226, 232, 240, 0.14)"
      : "rgba(15, 23, 42, 0.075)";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  const stepX = Math.max(260, Math.round(width * 0.55));
  const stepY = Math.max(180, Math.round(height * 0.24));

  for (let y = stepY * 0.5; y < height; y += stepY) {
    for (let x = stepX * 0.45; x < width + stepX * 0.3; x += stepX) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(-Math.PI / 6);
      ctx.fillText(watermarkText, 0, 0);
      ctx.restore();
    }
  }
  ctx.restore();
}

export function LibraryEbookDialog({
  book,
  onOpenChange,
  canDownload = false,
}: LibraryEbookDialogProps) {
  const { data: session } = authClient.useSession();
  const [loadingDoc, setLoadingDoc] = useState(false);
  const [renderingPage, setRenderingPage] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageInput, setPageInput] = useState("1");
  const [zoom, setZoom] = useState(1);
  const [readerTheme, setReaderTheme] = useState<ReaderTheme>("light");
  const [expanded, setExpanded] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [containerWidth, setContainerWidth] = useState(760);

  const pdfDocRef = useRef<PdfDocumentLike | null>(null);
  const renderTaskRef = useRef<{ cancel: () => void } | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  const watermarkText = useMemo(() => {
    const userName = session?.user?.name || "Pengguna SIMESA";
    const username =
      ((session?.user as Record<string, unknown> | undefined)?.username as
        | string
        | undefined) || "";
    const identity = username ? `${userName} (${username})` : userName;
    return `${identity} · SMK Penerbangan Dirgantara · ${getTodayWIB()}`;
  }, [session?.user]);

  // Pantau lebar area baca agar halaman PDF responsif (desktop & mobile)
  useEffect(() => {
    if (!book) return;
    const el = stageRef.current;
    if (!el) return;

    const updateWidth = () => {
      const w = el.clientWidth;
      if (w > 120) {
        setContainerWidth(w);
      }
    };
    updateWidth();

    const observer = new ResizeObserver(updateWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, [book, expanded]);

  // Blokir pintasan Ctrl+S / Ctrl+P saat pembaca terbuka untuk role non-pengunduh
  useEffect(() => {
    if (!book) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTypingInput =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);

      if (!canDownload && (e.ctrlKey || e.metaKey)) {
        const keyLower = e.key.toLowerCase();
        if (keyLower === "s" || keyLower === "p") {
          e.preventDefault();
          toast.info("Dokumen E-Book sekolah dilindungi dan hanya untuk dibaca di aplikasi.");
          return;
        }
      }

      if (isTypingInput) return;
      if (e.key === "ArrowRight" || e.key === "PageDown") {
        setCurrentPage((prev) => Math.min(Math.max(1, numPages), prev + 1));
      } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
        setCurrentPage((prev) => Math.max(1, prev - 1));
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [book, canDownload, numPages]);

  // Muat dokumen PDF internal melalui endpoint terproteksi
  useEffect(() => {
    let cancelled = false;
    const abortController = new AbortController();

    const cleanupDoc = () => {
      if (renderTaskRef.current) {
        try {
          renderTaskRef.current.cancel();
        } catch {
          // Abaikan pembatalan render
        }
        renderTaskRef.current = null;
      }
      if (pdfDocRef.current) {
        const oldDoc = pdfDocRef.current;
        pdfDocRef.current = null;
        void Promise.resolve(oldDoc.destroy()).catch(() => {});
      }
    };

    if (!book) {
      cleanupDoc();
      setNumPages(0);
      setCurrentPage(1);
      setPageInput("1");
      setZoom(1);
      setExpanded(false);
      setErrorMsg(null);
      setLoadingDoc(false);
      return;
    }

    setLoadingDoc(true);
    setErrorMsg(null);
    setNumPages(0);
    setCurrentPage(1);
    setPageInput("1");
    setZoom(1);

    (async () => {
      try {
        const res = await fetch(`/api/library/books/${book.id}/ebook`, {
          method: "GET",
          headers: { "X-Library-Reader": "1" },
          cache: "no-store",
          signal: abortController.signal,
        });
        if (!res.ok) {
          const errJson = await res.json().catch(() => ({}));
          throw new Error(
            errJson.error || "Berkas E-Book tidak tersedia atau akses dibatasi"
          );
        }

        const buffer = await res.arrayBuffer();
        if (cancelled) return;

        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

        const loadingTask = pdfjs.getDocument({
          data: new Uint8Array(buffer),
        });
        const loadedDoc = (await loadingTask.promise) as unknown as PdfDocumentLike;
        if (cancelled) {
          void Promise.resolve(loadedDoc.destroy()).catch(() => {});
          return;
        }

        cleanupDoc();
        pdfDocRef.current = loadedDoc;
        setNumPages(loadedDoc.numPages);
        setCurrentPage(1);
        setPageInput("1");
      } catch (err: unknown) {
        if (cancelled) return;
        if (err instanceof DOMException && err.name === "AbortError") return;
        setErrorMsg(
          err instanceof Error
            ? err.message
            : "Gagal memuat dokumen E-Book internal"
        );
      } finally {
        if (!cancelled) setLoadingDoc(false);
      }
    })();

    return () => {
      cancelled = true;
      abortController.abort();
      cleanupDoc();
    };
  }, [book]);

  // Sinkronkan kotak input halaman saat halaman aktif berubah
  useEffect(() => {
    setPageInput(String(currentPage));
  }, [currentPage]);

  // Render halaman aktif ke <canvas> dengan HiDPI & watermark dinamis
  const renderCurrentPage = useCallback(async () => {
    const doc = pdfDocRef.current;
    const canvas = canvasRef.current;
    if (!doc || !canvas || numPages <= 0) return;

    const safePage = Math.max(1, Math.min(numPages, currentPage));
    if (renderTaskRef.current) {
      try {
        renderTaskRef.current.cancel();
      } catch {
        // Abaikan pembatalan render sebelumnya
      }
      renderTaskRef.current = null;
    }

    setRenderingPage(true);
    try {
      const page = await doc.getPage(safePage);
      const baseViewport = page.getViewport({ scale: 1 });
      const availableWidth = Math.max(280, containerWidth - 32);
      const fitScale = Math.min(1.6, availableWidth / baseViewport.width);
      const effectiveScale = Math.max(0.5, fitScale * zoom);
      const cssViewport = page.getViewport({ scale: effectiveScale });

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const renderViewport = page.getViewport({ scale: effectiveScale * dpr });

      canvas.width = Math.floor(renderViewport.width);
      canvas.height = Math.floor(renderViewport.height);
      canvas.style.width = `${Math.floor(cssViewport.width)}px`;
      canvas.style.height = `${Math.floor(cssViewport.height)}px`;

      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const task = page.render({
        canvas,
        canvasContext: ctx,
        viewport: renderViewport,
      });
      renderTaskRef.current = task;
      await task.promise;

      // Gambar watermark dinamis langsung pada piksel kanvas
      drawDynamicWatermark(
        ctx,
        canvas.width,
        canvas.height,
        watermarkText,
        readerTheme
      );
    } catch (err: unknown) {
      const name = err instanceof Error ? err.name : "";
      if (name !== "RenderingCancelledException") {
        setErrorMsg("Terjadi kendala saat merender halaman E-Book");
      }
    } finally {
      setRenderingPage(false);
    }
  }, [numPages, currentPage, containerWidth, zoom, watermarkText, readerTheme]);

  useEffect(() => {
    if (!loadingDoc && numPages > 0) {
      void renderCurrentPage();
    }
  }, [loadingDoc, numPages, renderCurrentPage]);

  const handlePageJumpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const target = Number(pageInput);
    if (Number.isInteger(target) && target >= 1 && target <= numPages) {
      setCurrentPage(target);
    } else {
      setPageInput(String(currentPage));
    }
  };

  const handleDownloadPdf = async () => {
    if (!book || !canDownload || downloading) return;
    setDownloading(true);
    try {
      const res = await fetch(
        `/api/library/books/${book.id}/ebook?download=1`,
        {
          method: "GET",
          cache: "no-store",
        }
      );
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || "Gagal mengunduh berkas PDF");
      }
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      const fallbackName = `${book.kodeBuku}-${book.judul.replace(/[^a-zA-Z0-9-_]+/g, "-")}.pdf`;
      a.download = book.ebookFileName || fallbackName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 2000);
      toast.success("Berkas PDF E-Book berhasil diunduh");
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Gagal mengunduh berkas PDF"
      );
    } finally {
      setDownloading(false);
    }
  };

  const stageBgClass =
    readerTheme === "dark"
      ? "bg-slate-900 border-slate-700"
      : readerTheme === "sepia"
        ? "bg-[#f4ecd8] border-amber-200/80"
        : "bg-slate-100 border-slate-200";

  return (
    <Dialog open={Boolean(book)} onOpenChange={onOpenChange}>
      <DialogContent
        onContextMenu={(e) => {
          if (!canDownload) e.preventDefault();
        }}
        className={cn(
          "rounded-2xl flex flex-col gap-3 overflow-hidden transition-all select-none",
          expanded
            ? "sm:max-w-[96vw] w-[96vw] h-[94vh] max-h-[94vh]"
            : "sm:max-w-5xl w-[calc(100%-1.5rem)] max-h-[92vh]"
        )}
      >
        <DialogHeader className="min-w-0 pr-8 shrink-0">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <DialogTitle className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2 min-w-0">
              <FileText className="h-4 w-4 text-emerald-700 shrink-0" />
              <span className="truncate">{book?.judul || "Baca E-Book"}</span>
            </DialogTitle>
            {!canDownload && (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 shrink-0">
                <Lock className="h-3 w-3" />
                Baca Internal Terproteksi
              </span>
            )}
          </div>
          <DialogDescription className="text-xs text-slate-500 truncate">
            {book?.penulis}
            {book?.kodeBuku ? ` · ${book.kodeBuku}` : ""}
            {book?.kategori ? ` · ${book.kategori}` : ""}
          </DialogDescription>
        </DialogHeader>

        {/* Toolbar Pembaca E-Book */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 shrink-0">
          {/* Navigasi Halaman */}
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              aria-label="Halaman sebelumnya"
              disabled={loadingDoc || currentPage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className="cursor-pointer bg-white"
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>

            <form
              onSubmit={handlePageJumpSubmit}
              className="flex items-center gap-1.5 text-xs text-slate-600"
            >
              <span className="hidden sm:inline">Hal</span>
              <Input
                type="number"
                min={1}
                max={Math.max(1, numPages)}
                aria-label="Nomor halaman"
                value={pageInput}
                disabled={loadingDoc || numPages <= 0}
                onChange={(e) => setPageInput(e.target.value)}
                onBlur={handlePageJumpSubmit}
                className="h-8 w-14 text-center font-mono text-xs bg-white border-slate-200 rounded-lg px-1"
              />
              <span className="font-mono text-xs text-slate-500">
                / {numPages || "-"}
              </span>
            </form>

            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              aria-label="Halaman berikutnya"
              disabled={loadingDoc || currentPage >= numPages}
              onClick={() => setCurrentPage((p) => Math.min(numPages, p + 1))}
              className="cursor-pointer bg-white"
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>

          {/* Kontrol Zoom, Tema Baca, & Layar Penuh */}
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-0.5">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Perkecil halaman"
                disabled={loadingDoc || zoom <= 0.75}
                onClick={() =>
                  setZoom((z) => Math.max(0.75, Math.round((z - 0.15) * 100) / 100))
                }
                className="h-7 w-7 cursor-pointer"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </Button>
              <span className="font-mono text-[11px] font-semibold text-slate-700 w-10 text-center tabular-nums">
                {Math.round(zoom * 100)}%
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label="Perbesar halaman"
                disabled={loadingDoc || zoom >= 2}
                onClick={() =>
                  setZoom((z) => Math.min(2, Math.round((z + 0.15) * 100) / 100))
                }
                className="h-7 w-7 cursor-pointer"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                title="Reset Zoom 100%"
                aria-label="Reset zoom ke lebar layar"
                disabled={loadingDoc || zoom === 1}
                onClick={() => setZoom(1)}
                className="h-7 w-7 cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
              </Button>
            </div>

            <div className="inline-flex items-center gap-0.5 rounded-lg border border-slate-200 bg-white p-0.5">
              <Button
                type="button"
                variant={readerTheme === "light" ? "secondary" : "ghost"}
                size="icon-sm"
                title="Mode Terang"
                aria-label="Mode baca terang"
                onClick={() => setReaderTheme("light")}
                className="h-7 w-7 cursor-pointer"
              >
                <Sun className="h-3.5 w-3.5" />
              </Button>
              <Button
                type="button"
                variant={readerTheme === "sepia" ? "secondary" : "ghost"}
                size="sm"
                title="Mode Sepia (Nyaman Mata)"
                aria-label="Mode baca sepia"
                onClick={() => setReaderTheme("sepia")}
                className="h-7 px-2 text-[11px] font-semibold cursor-pointer"
              >
                Sepia
              </Button>
              <Button
                type="button"
                variant={readerTheme === "dark" ? "secondary" : "ghost"}
                size="icon-sm"
                title="Mode Gelap"
                aria-label="Mode baca gelap"
                onClick={() => setReaderTheme("dark")}
                className="h-7 w-7 cursor-pointer"
              >
                <Moon className="h-3.5 w-3.5" />
              </Button>
            </div>

            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              title={expanded ? "Keluar Layar Penuh" : "Perluas Layar Baca"}
              aria-label={expanded ? "Keluar layar penuh" : "Perluas layar baca"}
              onClick={() => setExpanded((prev) => !prev)}
              className="bg-white cursor-pointer"
            >
              {expanded ? (
                <Minimize2 className="h-3.5 w-3.5" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" />
              )}
            </Button>
          </div>
        </div>

        {/* Area Kanvas Pembaca E-Book */}
        <div
          ref={stageRef}
          onContextMenu={(e) => {
            if (!canDownload) e.preventDefault();
          }}
          className={cn(
            "relative flex-1 overflow-auto rounded-xl border p-3 sm:p-4 flex flex-col items-center",
            expanded ? "min-h-0" : "h-[60vh] min-h-[340px]",
            stageBgClass
          )}
        >
          {loadingDoc ? (
            <div className="my-auto flex flex-col items-center justify-center gap-2.5 py-16 text-slate-500">
              <Loader2 className="h-7 w-7 animate-spin text-emerald-600" />
              <p className="text-xs font-medium">
                Memuat dokumen E-Book internal sekolah...
              </p>
            </div>
          ) : errorMsg ? (
            <div className="my-auto max-w-md rounded-xl border border-rose-200 bg-rose-50 p-5 text-center space-y-2">
              <AlertCircle className="h-6 w-6 text-rose-600 mx-auto" />
              <p className="text-sm font-bold text-rose-900">
                E-Book Tidak Dapat Dibuka
              </p>
              <p className="text-xs text-rose-700 leading-relaxed">{errorMsg}</p>
            </div>
          ) : (
            <div className="relative flex flex-col items-center">
              {renderingPage && (
                <div className="absolute inset-0 z-10 flex items-center justify-center bg-white/40 backdrop-blur-[1px] rounded-lg">
                  <Loader2 className="h-6 w-6 animate-spin text-emerald-700" />
                </div>
              )}
              <canvas
                ref={canvasRef}
                draggable={false}
                onContextMenu={(e) => {
                  if (!canDownload) e.preventDefault();
                }}
                className={cn(
                  "rounded-lg shadow-md border border-slate-200/80 bg-white max-w-none transition-all",
                  readerTheme === "sepia" && "sepia-[0.22] contrast-[0.97]",
                  readerTheme === "dark" && "invert-[0.88] hue-rotate-180"
                )}
              />
            </div>
          )}
        </div>

        {/* Footer */}
        <DialogFooter className="shrink-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <p className="text-[11px] text-slate-500 text-left">
            {canDownload
              ? "Hak akses manajemen aktif: Anda dapat membaca di aplikasi maupun mengunduh berkas PDF resmi."
              : "Akses baca khusus warga aktif SMK Penerbangan Dirgantara. Dokumen diberi penanda akun pembaca dan tidak dapat diunduh."}
          </p>
          <div className="flex items-center justify-end gap-2 shrink-0">
            {canDownload && book && !errorMsg && (
              <Button
                type="button"
                size="sm"
                disabled={downloading || loadingDoc}
                onClick={() => void handleDownloadPdf()}
                className="gap-1.5 bg-emerald-700 hover:bg-emerald-800 text-white cursor-pointer"
              >
                {downloading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                Unduh PDF
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
              className="cursor-pointer"
            >
              Tutup
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
