"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Loader2,
  MessageSquare,
  Send,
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
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  buildMadingWhatsappMessage,
  formatMadingTimestampWib,
  type MadingPostItem,
} from "@/lib/mading";

interface ClassOption {
  id: string;
  namaKelas: string;
  tingkat: string;
}

interface MadingBroadcastDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  post: MadingPostItem | null;
  onBroadcasted: (postId: string, broadcastedAt: string) => void;
}

export function MadingBroadcastDialog({
  open,
  onOpenChange,
  post,
  onBroadcasted,
}: MadingBroadcastDialogProps) {
  const [targetScope, setTargetScope] = useState<"semua" | "tingkat" | "kelas">(
    "semua"
  );
  const [targetValue, setTargetValue] = useState("");
  const [pesan, setPesan] = useState("");
  const [useSchedule, setUseSchedule] = useState(false);
  const [scheduleAt, setScheduleAt] = useState("");
  const [confirmResend, setConfirmResend] = useState(false);
  const [classesList, setClassesList] = useState<ClassOption[]>([]);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!open || !post) return;
    setTargetScope("semua");
    setTargetValue("");
    setPesan(buildMadingWhatsappMessage(post));
    setUseSchedule(false);
    setScheduleAt("");
    setConfirmResend(false);

    fetch("/api/classes")
      .then((res) => (res.ok ? res.json() : []))
      .then((data: unknown) => {
        if (Array.isArray(data)) {
          setClassesList(data as ClassOption[]);
        }
      })
      .catch(() => {});
  }, [open, post]);

  const tingkatOptions = Array.from(
    new Set(classesList.map((c) => c.tingkat).filter(Boolean))
  ).sort();

  const handleSend = async () => {
    if (!post) return;
    if (pesan.trim().length < 10) {
      toast.error("Isi pesan siaran minimal 10 karakter.");
      return;
    }
    if (targetScope !== "semua" && !targetValue) {
      toast.error("Pilih target tingkat atau kelas terlebih dahulu.");
      return;
    }
    if (useSchedule && !scheduleAt) {
      toast.error("Pilih tanggal dan jam pengiriman terjadwal (WIB).");
      return;
    }
    if (post.broadcastedAt && !confirmResend) {
      toast.error(
        "Centang kotak konfirmasi siaran ulang untuk menyiarkan kembali pengumuman ini."
      );
      return;
    }

    setSending(true);
    try {
      const res = await fetch(`/api/mading/${post.id}/broadcast`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetScope,
          targetValue: targetScope === "semua" ? null : targetValue,
          pesan: pesan.trim(),
          scheduleAt: useSchedule ? scheduleAt : null,
          confirmResend: post.broadcastedAt ? confirmResend : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(
          data.error || "Gagal menyiarkan pengumuman ke WhatsApp."
        );
      }

      if (useSchedule) {
        if (data.scheduledToVercel) {
          toast.success(
            `Siaran dijadwalkan otomatis untuk ${data.createdCount} orang tua siswa.`
          );
        } else {
          toast.warning(
            `Antrean siaran dicatat untuk ${data.createdCount} orang tua, namun penjadwalan otomatis server belum aktif pada lingkungan ini.`
          );
        }
      } else if (data.simulatedCount > 0 && data.queuedCount === 0) {
        toast.success(
          `Berhasil dicatat dalam Mode Simulasi untuk ${data.simulatedCount} orang tua siswa.`
        );
      } else {
        toast.success(
          `Siaran WhatsApp masuk antrean pengiriman untuk ${data.queuedCount || data.createdCount} orang tua siswa.`
        );
      }

      if (data.broadcastedAt) {
        onBroadcasted(post.id, data.broadcastedAt);
      }
      onOpenChange(false);
    } catch (error: unknown) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Gagal memproses siaran WhatsApp."
      );
    } finally {
      setSending(false);
    }
  };

  if (!post) return null;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!sending) onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl">
        <DialogHeader>
          <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-emerald-600" />
            Siarkan Pengumuman ke WhatsApp Orang Tua
          </DialogTitle>
          <DialogDescription className="text-xs sm:text-sm text-slate-600">
            Pesan akan diproses langsung melalui layanan Notifikasi WhatsApp
            SIMESA ke orang tua siswa aktif yang terdaftar.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-1">
          {post.broadcastedAt && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/90 p-3 text-xs text-amber-900 space-y-2">
              <div className="flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">
                    Pengumuman ini sudah pernah disiarkan
                  </p>
                  <p className="mt-0.5 text-amber-800">
                    Terakhir disiarkan pada{" "}
                    <span className="font-mono">
                      {formatMadingTimestampWib(post.broadcastedAt)}
                    </span>
                    .
                  </p>
                </div>
              </div>
              <label className="flex items-center gap-2 pt-1 cursor-pointer font-medium">
                <input
                  type="checkbox"
                  checked={confirmResend}
                  onChange={(e) => setConfirmResend(e.target.checked)}
                  className="h-4 w-4 rounded border-amber-400 text-amber-700 cursor-pointer"
                />
                <span>Ya, saya ingin menyiarkan ulang pengumuman ini</span>
              </label>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Cakupan Penerima
              </Label>
              <Select
                value={targetScope}
                onValueChange={(v) => {
                  if (v) {
                    setTargetScope(v as "semua" | "tingkat" | "kelas");
                    setTargetValue("");
                  }
                }}
              >
                <SelectTrigger className="h-10 rounded-xl bg-slate-50 border-slate-200 text-xs cursor-pointer">
                  <SelectValue placeholder="Pilih cakupan" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="semua" className="text-xs">
                    Semua Siswa Aktif
                  </SelectItem>
                  <SelectItem value="tingkat" className="text-xs">
                    Berdasarkan Tingkat (X, XI, XII)
                  </SelectItem>
                  <SelectItem value="kelas" className="text-xs">
                    Berdasarkan Kelas Tertentu
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            {targetScope === "tingkat" && (
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">
                  Pilih Tingkat
                </Label>
                <Select
                  value={targetValue}
                  onValueChange={(v) => {
                    if (v) setTargetValue(v);
                  }}
                >
                  <SelectTrigger className="h-10 rounded-xl bg-slate-50 border-slate-200 text-xs cursor-pointer">
                    <SelectValue placeholder="Pilih tingkat" />
                  </SelectTrigger>
                  <SelectContent>
                    {tingkatOptions.map((t) => (
                      <SelectItem key={t} value={t} className="text-xs">
                        Tingkat {t}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {targetScope === "kelas" && (
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">
                  Pilih Kelas
                </Label>
                <Select
                  value={targetValue}
                  onValueChange={(v) => {
                    if (v) setTargetValue(v);
                  }}
                >
                  <SelectTrigger className="h-10 rounded-xl bg-slate-50 border-slate-200 text-xs cursor-pointer">
                    <SelectValue placeholder="Pilih kelas" />
                  </SelectTrigger>
                  <SelectContent>
                    {classesList.map((c) => (
                      <SelectItem
                        key={c.id}
                        value={c.namaKelas}
                        className="text-xs"
                      >
                        Kelas {c.namaKelas}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label
                htmlFor="mading-wa-pesan"
                className="text-xs font-semibold text-slate-700"
              >
                Pratinjau dan Sunting Teks Pesan WhatsApp
              </Label>
              <span className="text-[11px] text-slate-500">
                Variabel otomatis: {"{{nama_ortu}}"}, {"{{nama_siswa}}"},{" "}
                {"{{kelas}}"}
              </span>
            </div>
            <Textarea
              id="mading-wa-pesan"
              value={pesan}
              onChange={(e) => setPesan(e.target.value)}
              rows={9}
              className="rounded-xl bg-emerald-50/40 border-emerald-200/80 text-xs leading-relaxed font-sans"
            />
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5">
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={useSchedule}
                onChange={(e) => setUseSchedule(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-[#1e3a8a] cursor-pointer"
              />
              <CalendarClock className="h-3.5 w-3.5 text-[#1e3a8a]" />
              Jadwalkan pengiriman pada waktu tertentu (WIB)
            </label>
            {useSchedule && (
              <Input
                type="datetime-local"
                value={scheduleAt}
                onChange={(e) => setScheduleAt(e.target.value)}
                className="rounded-xl bg-white border-slate-200 text-xs font-mono"
              />
            )}
          </div>
        </div>

        <DialogFooter className="gap-2 pt-2 border-t border-slate-100">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={sending}
            onClick={() => onOpenChange(false)}
            className="rounded-xl cursor-pointer"
          >
            Batal
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={sending}
            onClick={() => void handleSend()}
            className="rounded-xl gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
          >
            {sending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : useSchedule ? (
              <CheckCircle2 className="h-3.5 w-3.5" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
            {useSchedule ? "Jadwalkan Siaran" : "Kirim Siaran Sekarang"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
