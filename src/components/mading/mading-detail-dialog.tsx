"use client";

import { useEffect, useState } from "react";
import {
  Calendar,
  CheckCircle2,
  Clock,
  Edit3,
  Loader2,
  MapPin,
  MessageSquare,
  Pin,
  PinOff,
  Trash2,
  User,
  XCircle,
  AlertCircle,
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
import { cn } from "@/lib/utils";
import { getRoleBadgeClass, ROLE_CONFIGS, type AppRole } from "@/lib/rbac";
import {
  formatAgendaDateLong,
  formatMadingTimestampWib,
  getMadingCategoryStyle,
  getMadingStatusStyle,
  type MadingPostItem,
} from "@/lib/mading";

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

  useEffect(() => {
    setShowRejectBox(false);
    setRejectReason("");
  }, [post?.id, open]);

  if (!post) return null;

  const catStyle = getMadingCategoryStyle(post.kategori);
  const statusStyle = getMadingStatusStyle(post.status);
  const roleLabel =
    ROLE_CONFIGS[post.authorRole as AppRole]?.label || post.authorRole;
  const paragraphs = post.konten
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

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

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!actionLoading) {
          setShowRejectBox(false);
          setRejectReason("");
          onOpenChange(next);
        }
      }}
    >
      <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl p-0 sm:p-0 gap-0">
        {/* Sampul atau Accent Banner */}
        {post.gambarSampul ? (
          <div className="relative h-56 sm:h-64 w-full bg-slate-900 overflow-hidden rounded-t-2xl">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={post.gambarSampul}
              alt={post.judul}
              className="h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-transparent to-transparent" />
            <div className="absolute bottom-3 left-5 right-5 flex flex-wrap items-center gap-2">
              <span
                className={cn(
                  "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold backdrop-blur-xs",
                  catStyle.bg,
                  catStyle.text,
                  catStyle.border
                )}
              >
                {post.kategori}
              </span>
              {post.isPinned && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/95 px-2.5 py-0.5 text-[11px] font-bold text-slate-950">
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
          </div>
        ) : (
          <div
            className={cn(
              "h-2 w-full rounded-t-2xl bg-gradient-to-r",
              catStyle.accentBar
            )}
          />
        )}

        <div className="p-5 sm:p-6 pr-12 sm:pr-12 space-y-5">
          <DialogHeader className="space-y-3 text-left">
            {!post.gambarSampul && (
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={cn(
                    "inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
                    catStyle.bg,
                    catStyle.text,
                    catStyle.border
                  )}
                >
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
            )}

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

          {/* Info Agenda Kegiatan */}
          {post.kategori === "Agenda Kegiatan" &&
            (post.tanggalAgenda || post.lokasiAgenda) && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/75 p-3.5 flex flex-wrap items-center gap-4 text-xs text-amber-950">
                {post.tanggalAgenda && (
                  <div className="flex items-center gap-2 font-semibold">
                    <Calendar className="h-4 w-4 text-amber-700" />
                    <span>{formatAgendaDateLong(post.tanggalAgenda)}</span>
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
                    Periksa kelayakan isi sebelum ditampilkan di papan mading
                    seluruh sekolah.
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
      </DialogContent>
    </Dialog>
  );
}
