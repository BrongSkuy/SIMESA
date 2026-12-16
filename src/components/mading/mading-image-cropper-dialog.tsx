"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  Check,
  Crop,
  Loader2,
  Lock,
  Maximize2,
  Move,
  RotateCcw,
  Scan,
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
import { cn } from "@/lib/utils";
import {
  MADING_POSTER_SPECS,
  type MadingPosterVariant,
} from "@/lib/mading";

type CropFitMode = "cover" | "contain";

interface MadingImageCropperDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  file: File | null;
  variant: MadingPosterVariant;
  submitting?: boolean;
  onConfirm: (croppedFile: File) => void | Promise<void>;
}

const MAX_OUTPUT_BYTES = 2.8 * 1024 * 1024; // Di bawah batas 3 MB server

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function canvasToJpegBlob(
  canvas: HTMLCanvasElement,
  quality: number
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("Gagal memproses hasil potongan gambar."));
          return;
        }
        resolve(blob);
      },
      "image/jpeg",
      quality
    );
  });
}

export function MadingImageCropperDialog({
  open,
  onOpenChange,
  file,
  variant,
  submitting = false,
  onConfirm,
}: MadingImageCropperDialogProps) {
  const spec = MADING_POSTER_SPECS[variant];
  const isPortrait = variant === "portrait";

  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [naturalSize, setNaturalSize] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [frameSize, setFrameSize] = useState<{
    width: number;
    height: number;
  }>({ width: 0, height: 0 });
  const [fitMode, setFitMode] = useState<CropFitMode>("cover");
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [processing, setProcessing] = useState(false);

  const [frameEl, setFrameEl] = useState<HTMLDivElement | null>(null);
  const imageElementRef = useRef<HTMLImageElement | null>(null);
  const dragStateRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  // Muat object URL dan dimensi alami gambar setiap kali file berubah
  useEffect(() => {
    if (!open || !file) {
      setObjectUrl(null);
      setNaturalSize(null);
      return;
    }

    const nextUrl = URL.createObjectURL(file);
    setObjectUrl(nextUrl);
    setNaturalSize(null);
    setZoom(1);
    setOffset({ x: 0, y: 0 });

    const img = new window.Image();
    img.onload = () => {
      imageElementRef.current = img;
      setNaturalSize({ width: img.naturalWidth, height: img.naturalHeight });
      // Untuk slot Potret: otomatis pilih mode "Pas Utuh" jika gambar sumber sudah potret
      // agar teks poster A4 atau 9:16 langsung terlihat utuh tanpa terpotong.
      if (variant === "portrait" && img.naturalHeight >= img.naturalWidth) {
        setFitMode("contain");
      } else {
        setFitMode("cover");
      }
    };
    img.onerror = () => {
      toast.error("Gagal membaca berkas gambar. Pilih berkas JPG, PNG, atau WebP yang valid.");
      onOpenChange(false);
    };
    img.src = nextUrl;

    return () => {
      URL.revokeObjectURL(nextUrl);
      imageElementRef.current = null;
    };
  }, [open, file, variant, onOpenChange]);

  // Amati ukuran bingkai crop aktual agar koordinat geser dan ekspor Canvas 100% sinkron
  useEffect(() => {
    if (!open || !frameEl) return;

    const updateSize = () => {
      const rect = frameEl.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setFrameSize({ width: rect.width, height: rect.height });
      }
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(frameEl);
    return () => observer.disconnect();
  }, [open, frameEl, variant]);

  const computeGeometry = useCallback(
    (targetZoom: number, targetFitMode: CropFitMode) => {
      if (
        !naturalSize ||
        frameSize.width <= 0 ||
        frameSize.height <= 0 ||
        naturalSize.width <= 0 ||
        naturalSize.height <= 0
      ) {
        return {
          dispW: 0,
          dispH: 0,
          maxOffsetX: 0,
          maxOffsetY: 0,
        };
      }

      const scaleX = frameSize.width / naturalSize.width;
      const scaleY = frameSize.height / naturalSize.height;
      const baseScale =
        targetFitMode === "contain"
          ? Math.min(scaleX, scaleY)
          : Math.max(scaleX, scaleY);

      const dispW = naturalSize.width * baseScale * targetZoom;
      const dispH = naturalSize.height * baseScale * targetZoom;
      const maxOffsetX = Math.max(0, (dispW - frameSize.width) / 2);
      const maxOffsetY = Math.max(0, (dispH - frameSize.height) / 2);

      return { dispW, dispH, maxOffsetX, maxOffsetY };
    },
    [frameSize.height, frameSize.width, naturalSize]
  );

  const effectiveFitMode: CropFitMode = isPortrait ? fitMode : "cover";
  const geometry = computeGeometry(zoom, effectiveFitMode);
  const clampedOffsetX = clamp(
    offset.x,
    -geometry.maxOffsetX,
    geometry.maxOffsetX
  );
  const clampedOffsetY = clamp(
    offset.y,
    -geometry.maxOffsetY,
    geometry.maxOffsetY
  );

  const canDrag = geometry.maxOffsetX > 0.5 || geometry.maxOffsetY > 0.5;

  const handleZoomChange = (nextZoom: number) => {
    const safeZoom = clamp(Number(nextZoom.toFixed(2)), 1, 3);
    const nextGeo = computeGeometry(safeZoom, effectiveFitMode);
    setZoom(safeZoom);
    setOffset((prev) => ({
      x: clamp(prev.x, -nextGeo.maxOffsetX, nextGeo.maxOffsetX),
      y: clamp(prev.y, -nextGeo.maxOffsetY, nextGeo.maxOffsetY),
    }));
  };

  const handleSwitchFitMode = (nextMode: CropFitMode) => {
    if (!isPortrait) return;
    setFitMode(nextMode);
    setZoom(1);
    setOffset({ x: 0, y: 0 });
  };

  const handleReset = () => {
    setZoom(1);
    setOffset({ x: 0, y: 0 });
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!canDrag || processing || submitting) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: clampedOffsetX,
      originY: clampedOffsetY,
    };
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    setOffset({
      x: clamp(drag.originX + dx, -geometry.maxOffsetX, geometry.maxOffsetX),
      y: clamp(drag.originY + dy, -geometry.maxOffsetY, geometry.maxOffsetY),
    });
  };

  const handlePointerEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (dragStateRef.current?.pointerId === e.pointerId) {
      dragStateRef.current = null;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    }
  };

  const handleApplyCrop = async () => {
    const img = imageElementRef.current;
    if (
      !img ||
      !file ||
      !naturalSize ||
      frameSize.width <= 0 ||
      frameSize.height <= 0 ||
      geometry.dispW <= 0 ||
      geometry.dispH <= 0
    ) {
      toast.error("Gambar belum siap diproses. Mohon tunggu sebentar.");
      return;
    }

    setProcessing(true);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = spec.width;
      canvas.height = spec.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        throw new Error("Peramban tidak mendukung pemrosesan gambar.");
      }

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";

      // Latar dasar elegan (penting untuk mode Pas Utuh atau gambar PNG transparan)
      ctx.fillStyle = "#091424";
      ctx.fillRect(0, 0, spec.width, spec.height);

      // Pada mode Pas Utuh (Potret), render latar blur halus dari poster itu sendiri
      // agar tepi kanvas menyatu rapi dengan palet warna poster
      if (effectiveFitMode === "contain") {
        const bgScale = Math.max(
          spec.width / naturalSize.width,
          spec.height / naturalSize.height
        );
        const bgW = naturalSize.width * bgScale * 1.08;
        const bgH = naturalSize.height * bgScale * 1.08;
        const bgX = (spec.width - bgW) / 2;
        const bgY = (spec.height - bgH) / 2;

        ctx.save();
        ctx.filter = "blur(26px) brightness(0.65)";
        ctx.drawImage(img, bgX, bgY, bgW, bgH);
        ctx.restore();
      }

      // Hitung posisi eksak gambar utama di kanvas (sinkron piksel dengan pratinjau)
      const imgLeft = frameSize.width / 2 + clampedOffsetX - geometry.dispW / 2;
      const imgTop = frameSize.height / 2 + clampedOffsetY - geometry.dispH / 2;
      const scaleToCanvas = spec.width / frameSize.width;

      const drawX = imgLeft * scaleToCanvas;
      const drawY = imgTop * scaleToCanvas;
      const drawW = geometry.dispW * scaleToCanvas;
      const drawH = geometry.dispH * scaleToCanvas;

      // Isi latar putih tepat di belakang gambar utama jika gambar sumber PNG transparan
      if (effectiveFitMode === "cover") {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, spec.width, spec.height);
      }

      ctx.drawImage(img, drawX, drawY, drawW, drawH);

      // Ekspor JPEG dengan kompresi adaptif agar kualitas tajam namun selalu di bawah batas 3 MB
      const qualitySteps = [spec.quality, 0.82, 0.74, 0.65];
      let blob: Blob | null = null;
      for (const q of qualitySteps) {
        const candidate = await canvasToJpegBlob(canvas, q);
        blob = candidate;
        if (candidate.size <= MAX_OUTPUT_BYTES) {
          break;
        }
      }

      if (!blob) {
        throw new Error("Gagal menghasilkan berkas gambar.");
      }

      const baseName =
        file.name.replace(/\.[^.]+$/, "").slice(0, 52) || "poster-mading";
      const suffix = variant === "portrait" ? "potret" : "lanskap";
      const outputFile = new File([blob], `${baseName}-${suffix}.jpg`, {
        type: "image/jpeg",
      });

      await onConfirm(outputFile);
    } catch (error: unknown) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Gagal memproses penyesuaian poster."
      );
    } finally {
      setProcessing(false);
    }
  };

  const isBusy = processing || submitting;
  const sourceIsPortrait =
    naturalSize !== null && naturalSize.height > naturalSize.width;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!isBusy) onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-2xl max-h-[92dvh] overflow-y-auto rounded-2xl">
        <DialogHeader className="space-y-1.5">
          <DialogTitle className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
            <Crop className="h-4 w-4 text-[#1e3a8a]" />
            Sesuaikan {spec.label}
          </DialogTitle>
          <DialogDescription className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            {variant === "landscape"
              ? "Bingkai potong dikunci pada rasio lanskap 16:9 agar tampilan awal papan mading selalu pas dan tidak terpotong. Geser dan perbesar gambar untuk memilih area sorotan terbaik."
              : "Bingkai poster dikunci pada rasio potret 3:4 agar informasi detail tampil utuh dan tajam saat diklik. Pilih Pas Utuh bila poster penuh teks hingga tepi."}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-1">
          {/* Info Template Rasio Terkunci & Switch Mode khusus Potret */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-slate-700">
              <span className="inline-flex items-center gap-1 rounded-full bg-[#1e3a8a] px-2.5 py-0.5 text-white">
                <Lock className="h-3 w-3" />
                Template Terkunci {spec.ratioLabel}
              </span>
              <span className="font-mono text-slate-500">
                Hasil {spec.width} × {spec.height} px
              </span>
            </div>

            {isPortrait && (
              <div
                className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5 gap-0.5"
                role="group"
                aria-label="Mode penyesuaian poster potret"
              >
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => handleSwitchFitMode("contain")}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer",
                    fitMode === "contain"
                      ? "bg-[#1e3a8a] text-white shadow-2xs"
                      : "text-slate-600 hover:bg-slate-100"
                  )}
                >
                  <Scan className="h-3 w-3" />
                  Pas Utuh
                </button>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => handleSwitchFitMode("cover")}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer",
                    fitMode === "cover"
                      ? "bg-[#1e3a8a] text-white shadow-2xs"
                      : "text-slate-600 hover:bg-slate-100"
                  )}
                >
                  <Maximize2 className="h-3 w-3" />
                  Isi Penuh
                </button>
              </div>
            )}
          </div>

          {variant === "landscape" && sourceIsPortrait && (
            <div className="rounded-xl border border-blue-200 bg-blue-50/80 px-3 py-2 text-[11px] text-blue-900 leading-relaxed">
              <strong>Foto potret terdeteksi:</strong> Geser gambar ke atas atau
              bawah untuk menentukan bagian judul dan visual utama yang akan
              tampil sebagai sorotan lanskap 16:9 di halaman depan.
            </div>
          )}

          {/* Area Kanvas Crop Interaktif */}
          <div className="flex justify-center rounded-2xl border border-slate-200 bg-slate-950/95 p-3 sm:p-4">
            <div
              ref={setFrameEl}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerEnd}
              onPointerCancel={handlePointerEnd}
              className={cn(
                "relative overflow-hidden rounded-xl border-2 border-amber-400/90 shadow-lg bg-[#091424] touch-none select-none",
                variant === "landscape"
                  ? "w-full aspect-video"
                  : "w-full max-w-[330px] aspect-[3/4]",
                canDrag && !isBusy
                  ? "cursor-grab active:cursor-grabbing"
                  : "cursor-default"
              )}
              aria-label={`Area penyesuaian ${spec.label}`}
            >
              {/* Latar blur ambient khusus mode Pas Utuh Potret */}
              {objectUrl && effectiveFitMode === "contain" && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={objectUrl}
                  alt=""
                  aria-hidden="true"
                  draggable={false}
                  className="pointer-events-none absolute inset-0 h-full w-full object-cover scale-110 blur-xl brightness-65"
                />
              )}

              {/* Gambar utama yang dapat digeser & di-zoom */}
              {objectUrl && geometry.dispW > 0 && geometry.dispH > 0 ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={objectUrl}
                  alt="Pratinjau penyesuaian poster"
                  draggable={false}
                  style={{
                    width: `${geometry.dispW}px`,
                    height: `${geometry.dispH}px`,
                    left: `${frameSize.width / 2 + clampedOffsetX - geometry.dispW / 2}px`,
                    top: `${frameSize.height / 2 + clampedOffsetY - geometry.dispH / 2}px`,
                  }}
                  className="pointer-events-none absolute max-w-none select-none"
                />
              ) : (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-slate-300">
                  <Loader2 className="h-5 w-5 animate-spin text-amber-400" />
                  <span className="text-xs">Memuat pratinjau gambar...</span>
                </div>
              )}

              {/* Garis panduan komposisi 3x3 */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3"
              >
                {Array.from({ length: 9 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="border border-white/15"
                  />
                ))}
              </div>

              {/* Petunjuk geser mengambang */}
              {canDrag && (
                <div className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 inline-flex items-center gap-1 rounded-full bg-slate-950/75 border border-white/15 px-2.5 py-1 text-[10px] font-medium text-white backdrop-blur-xs">
                  <Move className="h-3 w-3 text-amber-300" />
                  Seret gambar untuk mengatur posisi
                </div>
              )}
            </div>
          </div>

          {/* Kontrol Zoom & Reset */}
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-2.5">
            <div className="flex items-center gap-2 flex-1 min-w-[200px]">
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                disabled={isBusy || zoom <= 1}
                onClick={() => handleZoomChange(zoom - 0.15)}
                aria-label="Perkecil gambar"
                className="h-8 w-8 rounded-lg cursor-pointer"
              >
                <ZoomOut className="h-3.5 w-3.5" />
              </Button>

              <input
                type="range"
                min={1}
                max={3}
                step={0.05}
                value={zoom}
                disabled={isBusy}
                onChange={(e) => handleZoomChange(Number(e.target.value))}
                aria-label="Atur tingkat perbesaran gambar"
                className="flex-1 accent-[#1e3a8a] cursor-pointer"
              />

              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                disabled={isBusy || zoom >= 3}
                onClick={() => handleZoomChange(zoom + 0.15)}
                aria-label="Perbesar gambar"
                className="h-8 w-8 rounded-lg cursor-pointer"
              >
                <ZoomIn className="h-3.5 w-3.5" />
              </Button>

              <span className="w-12 text-right font-mono text-xs font-semibold tabular-nums text-slate-700">
                {Math.round(zoom * 100)}%
              </span>
            </div>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={isBusy}
              onClick={handleReset}
              className="rounded-lg gap-1.5 text-xs text-slate-600 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Atur Ulang
            </Button>
          </div>
        </div>

        <DialogFooter className="gap-2 pt-2 border-t border-slate-100">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isBusy}
            onClick={() => onOpenChange(false)}
            className="rounded-xl cursor-pointer"
          >
            Batal
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={isBusy || !naturalSize}
            onClick={() => void handleApplyCrop()}
            className="rounded-xl gap-1.5 bg-[#1e3a8a] hover:bg-[#172554] text-white cursor-pointer"
          >
            {isBusy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Check className="h-3.5 w-3.5" />
            )}
            Terapkan dan Unggah
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
