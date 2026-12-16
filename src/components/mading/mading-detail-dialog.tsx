"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  Expand,
  FileImage,
  Loader2,
  MapPin,
  MessageSquare,
  Pin,
  PinOff,
  Trash2,
  User,
  X,
  XCircle,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn, getTodayWIB } from "@/lib/utils";
import { getRoleBadgeClass, ROLE_CONFIGS, type AppRole } from "@/lib/rbac";
import {
  formatAgendaDateLong,
  formatMadingTimestampWib,
  getMadingCategoryStyle,
  getMadingStatusStyle,
  type MadingPostItem,
  type MadingPosterVariant,
} from "@/lib/mading";
import {
  MadingAgendaCountdownBadge,
  MadingCategoryIcon,
  MadingPushPin,
  MadingTapeStrip,
} from "@/components/mading/mading-board-decor";

interface MadingDetailDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  post: MadingPostItem | null;
  onEdit: (post: MadingPostItem) => void;
  onRequestDelete: (post: MadingPostItem) => void;
  onRequestBroadcast: (post: MadingPostItem) => void;
  onPostUpdated: (post: MadingPostItem) => void;
}

export function MadingDetailDialog({
  open,
  onOpenChange,
  post,
  onEdit,
  onRequestDelete,
  onRequestBroadcast,
  onPostUpdated,
}: MadingDetailDialogProps) {
  const [actionLoading, setActionLoading] = useState(false);
  const [showRejectBox, setShowRejectBox] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [activePosterTab, setActivePosterTab] =
    useState<MadingPosterVariant>("portrait");
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxZoom, setLightboxZoom] = useState<1 | 1.5 | 2>(1);
  const lightboxRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    setShowRejectBox(false);
    setRejectReason("");
    setLightboxOpen(false);
    setLightboxZoom(1);
    if (post?.gambarPosterDetail) {
      setActivePosterTab("portrait");
    } else if (post?.gambarSampul) {
      setActivePosterTab("landscape");
    }
  }, [post?.id, post?.gambarPosterDetail, post?.gambarSampul, open]);

  // Sinkronisasi native <dialog> lightbox top-layer + fallback light-dismiss untuk Safari
  useEffect(() => {
    const dialogEl = lightboxRef.current;
    if (!dialogEl) return;

    if (lightboxOpen) {
      if (!dialogEl.open) {
        dialogEl.showModal();
      }
    } else if (dialogEl.open) {
      dialogEl.close();
    }
  }, [lightboxOpen]);

  useEffect(() => {
    const dialogEl = lightboxRef.current;
    if (!dialogEl || !lightboxOpen) return;
    if (
      typeof HTMLDialogElement !== "undefined" &&
      "closedBy" in HTMLDialogElement.prototype
    ) {
      return;
    }

    const isOutside = (e: PointerEvent) => {
      const r = dialogEl.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };

    let pressedOutside = false;
    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        dialogEl.close();
      }
    };

    dialogEl.addEventListener("pointerdown", onPointerDown);
    dialogEl.addEventListener("pointerup", onPointerUp);
    return () => {
      dialogEl.removeEventListener("pointerdown", onPointerDown);
      dialogEl.removeEventListener("pointerup", onPointerUp);
    };
  }, [lightboxOpen]);

  if (!post) return null;

  const catStyle = getMadingCategoryStyle(post.kategori);
  const statusStyle = getMadingStatusStyle(post.status);
  const todayWib = getTodayWIB();
  const isLiterasi = post.kategori === "Karya Literasi Siswa";
  const roleLabel =
    ROLE_CONFIGS[post.authorRole as AppRole]?.label || post.authorRole;
  const paragraphs = post.konten
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const hasPortraitPoster = Boolean(post.gambarPosterDetail);
  const hasLandscapePoster = Boolean(post.gambarSampul);
  const hasBothPosters = hasPortraitPoster && hasLandscapePoster;

  const displayedVariant: MadingPosterVariant =
    activePosterTab === "portrait" && hasPortraitPoster
      ? "portrait"
      : hasLandscapePoster
        ? "landscape"
        : "portrait";

  const displayedPosterUrl =
    displayedVariant === "portrait"
      ? post.gambarPosterDetail
      : post.gambarSampul;

  const displayedPosterLabel =
    displayedVariant === "portrait"
      ? "Poster Informasi Lengkap (Potret 3:4)"
      : "Poster Sorotan Awal (Lanskap 16:9)";

  const downloadFileName = `${post.slug}-${displayedVariant === "portrait" ? "poster-detail" : "poster-sorotan"}.jpg`;

  const handleTogglePin = async () => {
    setActionLoading(true);
    try {
      const res = await fetch(`/api/mading/${post.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "toggle_pin",
          isPinned: !post.isPinned,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Gagal memperbarui status sematan.");
      }
      toast.success(
        data.post.isPinned
          ? "Informasi berhasil disematkan di bagian atas."
          : "Sematan informasi berhasil dilepas."
      );
      onPostUpdated(data.post);
    } catch (error: unknown) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Gagal memperbarui status sematan."
      );
    } finally {
      setActionLoading(false);
    }
  };

  const handleModerate = async (action: "approve" | "reject") => {
    if (action === "reject" && rejectReason.trim().length < 5) {
      toast.error("Tuliskan catatan alasan revisi minimal 5 karakter.");
      return;
    }

    setActionLoading(true);
    try {
      const res = await fetch(`/api/mading/${post.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          catatanModerasi:
            action === "reject" ? rejectReason.trim() : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Gagal memproses moderasi karya.");
      }
      toast.success(
        action === "approve"
          ? "Karya literasi siswa disetujui dan langsung terbit di papan mading."
          : "Karya dikembalikan ke siswa dengan catatan revisi."
      );
      setShowRejectBox(false);
      setRejectReason("");
      onPostUpdated(data.post);
    } catch (error: unknown) {
      toast.error(
        error instanceof Error ? error.message : "Gagal memproses moderasi."
      );
    } finally {
      setActionLoading(false);
    }
  };

  const openLightbox = () => {
    if (!displayedPosterUrl) return;
    setLightboxZoom(1);
    setLightboxOpen(true);
  };

  const cycleLightboxZoom = () => {
    setLightboxZoom((prev) => (prev === 1 ? 1.5 : prev === 1.5 ? 2 : 1));
  };

  const detailInfoContent = (
    <div className="p-5 sm:p-6 pr-12 sm:pr-12 space-y-5">
      <DialogHeader className="space-y-3 text-left">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
              catStyle.bg,
              catStyle.text,
              catStyle.border
            )}
          >
            <MadingCategoryIcon kategori={post.kategori} className="h-3 w-3" />
            {post.kategori}
          </span>
          {post.isPinned && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 border border-amber-300 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900">
              <Pin className="h-3 w-3" />
              Disematkan
            </span>
          )}
          {post.status !== "Dipublikasikan" && (
            <span
              className={cn(
                "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
                statusStyle.bg,
                statusStyle.text,
                statusStyle.border
              )}
            >
              {statusStyle.label}
            </span>
          )}
        </div>

        <DialogTitle className="text-lg sm:text-xl font-bold text-slate-900 leading-snug">
          {post.judul}
        </DialogTitle>

        <DialogDescription className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
            <User className="h-3.5 w-3.5 text-slate-400" />
            {post.authorName}
          </span>
          <span
            className={cn(
              "inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold",
              getRoleBadgeClass(post.authorRole, "light")
            )}
          >
            {roleLabel}
          </span>
          <span className="inline-flex items-center gap-1 font-mono text-[11px] text-slate-500">
            <Clock className="h-3.5 w-3.5 text-slate-400" />
            {formatMadingTimestampWib(post.publishedAt || post.createdAt)}
          </span>
        </DialogDescription>
      </DialogHeader>

      {/* Fallback Poster Lanskap Utuh bila data lama belum memiliki Poster Potret */}
      {!hasPortraitPoster && hasLandscapePoster && post.gambarSampul && (
        <div className="space-y-2">
          <button
            type="button"
            onClick={openLightbox}
            aria-label={`Perbesar ${post.judul}`}
            className="group relative block w-full aspect-video rounded-xl overflow-hidden border border-slate-200 bg-[#091424] cursor-zoom-in focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1e3a8a]"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={post.gambarSampul}
              alt={post.judul}
              className="block h-full w-full object-cover transition-all duration-300 group-hover:brightness-105"
            />
            <span className="pointer-events-none absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-full bg-slate-950/85 border border-white/15 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-xs opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity duration-200">
              <Expand className="h-3 w-3 text-amber-300" />
              Klik untuk Perbesar
            </span>
          </button>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={openLightbox}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 transition-colors cursor-pointer"
            >
              <ZoomIn className="h-3.5 w-3.5 text-[#1e3a8a]" />
              Perbesar Penuh
            </button>
            <a
              href={post.gambarSampul}
              download={downloadFileName}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 transition-colors"
            >
              <Download className="h-3.5 w-3.5 text-[#1e3a8a]" />
              Unduh Poster
            </a>
          </div>
        </div>
      )}

      {/* Info Agenda Kegiatan */}
      {post.kategori === "Agenda Kegiatan" &&
        (post.tanggalAgenda || post.lokasiAgenda) && (
          <div className="rounded-xl border border-amber-200 bg-amber-50/75 p-3.5 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-amber-950">
            {post.tanggalAgenda && (
              <div className="flex flex-wrap items-center gap-2 font-semibold">
                <Calendar className="h-4 w-4 text-amber-700" />
                <span>{formatAgendaDateLong(post.tanggalAgenda)}</span>
                <MadingAgendaCountdownBadge
                  tanggalAgenda={post.tanggalAgenda}
                  todayWib={todayWib}
                />
              </div>
            )}
            {post.lokasiAgenda && (
              <div className="flex items-center gap-2 text-amber-900">
                <MapPin className="h-4 w-4 text-amber-700" />
                <span>{post.lokasiAgenda}</span>
              </div>
            )}
          </div>
        )}

      {/* Catatan Moderasi jika ditolak */}
      {post.status === "Ditolak" && post.catatanModerasi && (
        <div className="rounded-xl border border-rose-200 bg-rose-50/80 p-3.5 text-xs text-rose-900 flex items-start gap-2.5">
          <AlertCircle className="h-4 w-4 text-rose-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold">
              Catatan Revisi dari {post.moderatedBy || "Moderator"}
            </p>
            <p className="leading-relaxed">{post.catatanModerasi}</p>
          </div>
        </div>
      )}

      {/* Indikator Broadcast WhatsApp */}
      {post.broadcastedAt && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-900 flex items-center gap-2">
          <MessageSquare className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
          <span>
            Pernah disiarkan ke WhatsApp orang tua pada{" "}
            <strong className="font-mono">
              {formatMadingTimestampWib(post.broadcastedAt)}
            </strong>
          </span>
        </div>
      )}

      {/* Isi Artikel Aman (Tanpa dangerouslySetInnerHTML) */}
      <div className="rounded-xl bg-slate-50/70 border border-slate-100 p-4 sm:p-5 space-y-3.5">
        <p className="text-xs sm:text-sm font-medium text-slate-700 leading-relaxed border-l-2 border-[#1e3a8a] pl-3">
          {post.ringkasan}
        </p>
        <div className="space-y-3 text-xs sm:text-sm text-slate-800 leading-relaxed">
          {paragraphs.map((paragraph, idx) => (
            <p key={idx} className="whitespace-pre-line">
              {paragraph}
            </p>
          ))}
        </div>
      </div>

      {/* Kotak Moderasi Khusus Moderator */}
      {post.permissions.canModerate && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-slate-900">
                Tinjauan Moderasi Karya Siswa
              </p>
              <p className="text-[11px] text-slate-600">
                Periksa kelayakan isi dan kedua poster sebelum ditampilkan di
                papan mading seluruh sekolah.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                disabled={actionLoading}
                onClick={() => void handleModerate("approve")}
                className="rounded-xl gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
              >
                {actionLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                )}
                Setujui dan Terbitkan
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={actionLoading}
                onClick={() => setShowRejectBox((v) => !v)}
                className="rounded-xl gap-1.5 border-rose-300 text-rose-700 hover:bg-rose-50 cursor-pointer"
              >
                <XCircle className="h-3.5 w-3.5" />
                Minta Revisi
              </Button>
            </div>
          </div>

          {showRejectBox && (
            <div className="space-y-2 pt-2 border-t border-blue-200/70">
              <Textarea
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Tuliskan catatan perbaikan agar siswa dapat menyempurnakan karyanya..."
                rows={3}
                className="rounded-xl bg-white border-rose-200 text-xs"
              />
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={actionLoading}
                  onClick={() => setShowRejectBox(false)}
                  className="rounded-xl text-xs cursor-pointer"
                >
                  Batal
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={actionLoading}
                  onClick={() => void handleModerate("reject")}
                  className="rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs cursor-pointer"
                >
                  Kirim Catatan Revisi
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Bar Aksi Kontekstual */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
        <div className="flex flex-wrap items-center gap-2">
          {post.permissions.canBroadcast && (
            <Button
              type="button"
              size="sm"
              disabled={actionLoading}
              onClick={() => onRequestBroadcast(post)}
              className="rounded-xl gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              Siarkan ke WhatsApp
            </Button>
          )}

          {post.permissions.canPin && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={actionLoading}
              onClick={() => void handleTogglePin()}
              className="rounded-xl gap-1.5 border-amber-300 text-amber-800 hover:bg-amber-50 cursor-pointer"
            >
              {post.isPinned ? (
                <>
                  <PinOff className="h-3.5 w-3.5" />
                  Lepas Sematan
                </>
              ) : (
                <>
                  <Pin className="h-3.5 w-3.5" />
                  Sematkan
                </>
              )}
            </Button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {post.permissions.canEdit && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={actionLoading}
              onClick={() => {
                onOpenChange(false);
                onEdit(post);
              }}
              className="rounded-xl gap-1.5 cursor-pointer"
            >
              <Edit3 className="h-3.5 w-3.5" />
              {post.status === "Ditolak" && post.isMine
                ? "Perbaiki Karya"
                : "Sunting"}
            </Button>
          )}

          {post.permissions.canDelete && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={actionLoading}
              onClick={() => onRequestDelete(post)}
              className="rounded-xl gap-1.5 border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Hapus
            </Button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!actionLoading && !lightboxOpen) {
            setShowRejectBox(false);
            setRejectReason("");
            onOpenChange(next);
          }
        }}
      >
        <DialogContent
          className={cn(
            "max-h-[90dvh] overflow-y-auto rounded-2xl p-0 sm:p-0 gap-0",
            hasPortraitPoster
              ? "sm:max-w-4xl lg:max-w-5xl"
              : "sm:max-w-3xl"
          )}
        >
          {hasPortraitPoster ? (
            <div className="grid grid-cols-1 lg:grid-cols-[minmax(300px,400px)_1fr]">
              {/* Kolom Kiri: Panel Poster Potret Lengkap (Utuh Tanpa Terpotong) */}
              <div className="mading-board-surface rounded-t-2xl lg:rounded-tr-none lg:rounded-l-2xl border-b lg:border-b-0 lg:border-r border-slate-200/80 p-4 sm:p-5">
                <div className="lg:sticky lg:top-4 space-y-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 pr-10 lg:pr-0">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-700">
                      <FileImage className="h-3.5 w-3.5 text-[#1e3a8a]" />
                      {displayedVariant === "portrait"
                        ? "Poster Info Lengkap"
                        : "Banner Sorotan"}
                    </span>

                    {hasBothPosters && (
                      <div
                        className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5 gap-0.5"
                        role="group"
                        aria-label="Pilih tampilan poster"
                      >
                        <button
                          type="button"
                          onClick={() => setActivePosterTab("portrait")}
                          className={cn(
                            "rounded-md px-2 py-1 text-[10px] font-semibold transition-colors cursor-pointer",
                            displayedVariant === "portrait"
                              ? "bg-[#1e3a8a] text-white"
                              : "text-slate-600 hover:bg-slate-100"
                          )}
                        >
                          Poster Potret
                        </button>
                        <button
                          type="button"
                          onClick={() => setActivePosterTab("landscape")}
                          className={cn(
                            "rounded-md px-2 py-1 text-[10px] font-semibold transition-colors cursor-pointer",
                            displayedVariant === "landscape"
                              ? "bg-[#1e3a8a] text-white"
                              : "text-slate-600 hover:bg-slate-100"
                          )}
                        >
                          Banner Depan
                        </button>
                      </div>
                    )}
                  </div>

                  {displayedPosterUrl && (
                    <div className="relative pt-2 mx-auto w-full max-w-[360px]">
                      {isLiterasi ? (
                        <MadingTapeStrip className="absolute top-0 left-1/2 -translate-x-1/2 z-10" />
                      ) : (
                        <MadingPushPin
                          tone={post.isPinned ? "gold" : catStyle.pinTone}
                          size="sm"
                          className="absolute top-0 left-1/2 -translate-x-1/2 z-10"
                        />
                      )}
                      <div className="rounded-2xl border border-slate-200/90 bg-white p-2 shadow-[0_10px_24px_-14px_rgba(9,20,36,0.28)]">
                        <button
                          type="button"
                          onClick={openLightbox}
                          aria-label={`Perbesar ${displayedPosterLabel} untuk ${post.judul}`}
                          className={cn(
                            "group relative block w-full rounded-xl overflow-hidden border border-slate-200/80 bg-[#091424] cursor-zoom-in focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1e3a8a]",
                            displayedVariant === "portrait"
                              ? "aspect-[3/4]"
                              : "aspect-video"
                          )}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={displayedPosterUrl}
                            alt={`${displayedPosterLabel} ${post.judul}`}
                            className="block h-full w-full object-cover transition-all duration-300 group-hover:brightness-105"
                          />
                          <span className="pointer-events-none absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-full bg-slate-950/85 border border-white/15 px-2.5 py-1 text-[10px] font-semibold text-white backdrop-blur-xs opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity duration-200">
                            <Expand className="h-3 w-3 text-amber-300" />
                            Klik untuk Perbesar
                          </span>
                        </button>
                      </div>
                    </div>
                  )}

                  {displayedPosterUrl && (
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={openLightbox}
                        className="flex-1 rounded-xl gap-1.5 text-xs bg-white cursor-pointer"
                      >
                        <ZoomIn className="h-3.5 w-3.5 text-[#1e3a8a]" />
                        Perbesar Penuh
                      </Button>
                      <a
                        href={displayedPosterUrl}
                        download={downloadFileName}
                        className="inline-flex items-center justify-center gap-1.5 h-8 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 px-3 text-xs font-medium text-slate-700 transition-colors"
                      >
                        <Download className="h-3.5 w-3.5 text-[#1e3a8a]" />
                        Unduh
                      </a>
                    </div>
                  )}
                </div>
              </div>

              {/* Kolom Kanan: Uraian Detail dan Aksi */}
              {detailInfoContent}
            </div>
          ) : (
            detailInfoContent
          )}
        </DialogContent>
      </Dialog>

      {/* Lightbox Layar Penuh Native <dialog> (Top-Layer, Esc & Klik Luar Otomatis) */}
      <dialog
        ref={lightboxRef}
        aria-label={`Pratinjau layar penuh ${displayedPosterLabel}`}
        onClose={() => {
          setLightboxOpen(false);
          setLightboxZoom(1);
        }}
        {...({ closedby: "any" } as Record<string, string>)}
        className="m-auto max-h-[96dvh] max-w-[96dvw] w-fit overflow-hidden rounded-2xl border border-white/15 bg-slate-950/95 p-0 text-white shadow-2xl backdrop:bg-slate-950/85 backdrop:backdrop-blur-xs open:flex open:flex-col"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-slate-900/90 px-4 py-3">
          <div className="min-w-0">
            <p className="text-xs font-bold text-white truncate max-w-[55dvw]">
              {post.judul}
            </p>
            <p className="text-[11px] text-slate-300">
              {displayedPosterLabel}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={cycleLightboxZoom}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 hover:bg-white/20 px-2.5 py-1.5 text-xs font-semibold text-white transition-colors cursor-pointer"
            >
              {lightboxZoom > 1 ? (
                <ZoomOut className="h-3.5 w-3.5 text-amber-300" />
              ) : (
                <ZoomIn className="h-3.5 w-3.5 text-amber-300" />
              )}
              {Math.round(lightboxZoom * 100)}%
            </button>

            {displayedPosterUrl && (
              <a
                href={displayedPosterUrl}
                download={downloadFileName}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/10 hover:bg-white/20 px-2.5 py-1.5 text-xs font-semibold text-white transition-colors"
              >
                <Download className="h-3.5 w-3.5 text-amber-300" />
                Unduh
              </a>
            )}

            <button
              type="button"
              autoFocus
              onClick={() => lightboxRef.current?.close()}
              aria-label="Tutup tampilan layar penuh"
              className="inline-flex items-center gap-1 rounded-lg bg-white/15 hover:bg-white/25 px-2.5 py-1.5 text-xs font-semibold text-white transition-colors cursor-pointer"
            >
              <X className="h-4 w-4" />
              Tutup
            </button>
          </div>
        </div>

        <div className="overflow-auto p-3 sm:p-5 flex items-center justify-center max-h-[84dvh] max-w-[94dvw]">
          {displayedPosterUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={displayedPosterUrl}
              alt={`${displayedPosterLabel} ${post.judul}`}
              onClick={cycleLightboxZoom}
              style={
                lightboxZoom > 1
                  ? {
                      width: `${Math.round(lightboxZoom * 100)}%`,
                      maxWidth: "none",
                      maxHeight: "none",
                    }
                  : undefined
              }
              className={cn(
                "rounded-xl object-contain transition-all duration-200",
                lightboxZoom === 1
                  ? "max-h-[78dvh] max-w-[88dvw] cursor-zoom-in"
                  : "cursor-zoom-out"
              )}
            />
          )}
        </div>
      </dialog>
    </>
  );
}
