"use client";

import { useEffect, useState } from "react";
import { CalendarDays, Loader2, Save } from "lucide-react";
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
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DEFAULT_PERIODE, getTodayWIB } from "@/lib/utils";
import type { EvaluationPeriodItem } from "@/lib/evaluations";

interface EvaluationPeriodDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingPeriod?: EvaluationPeriodItem | null;
  availableAcademicPeriods: string[];
  onSaved: () => void;
}

function addDaysIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

export function EvaluationPeriodDialog({
  open,
  onOpenChange,
  editingPeriod,
  availableAcademicPeriods,
  onSaved,
}: EvaluationPeriodDialogProps) {
  const [namaPeriode, setNamaPeriode] = useState("");
  const [periodeAkademik, setPeriodeAkademik] = useState(DEFAULT_PERIODE);
  const [tanggalMulai, setTanggalMulai] = useState("");
  const [tanggalSelesai, setTanggalSelesai] = useState("");
  const [deskripsi, setDeskripsi] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);

  const periodOptions = Array.from(
    new Set([
      ...(availableAcademicPeriods.length > 0
        ? availableAcademicPeriods
        : [DEFAULT_PERIODE]),
      ...(editingPeriod?.periodeAkademik ? [editingPeriod.periodeAkademik] : []),
    ])
  );

  useEffect(() => {
    if (!open) return;
    if (editingPeriod) {
      setNamaPeriode(editingPeriod.namaPeriode);
      setPeriodeAkademik(editingPeriod.periodeAkademik);
      setTanggalMulai(editingPeriod.tanggalMulai);
      setTanggalSelesai(editingPeriod.tanggalSelesai);
      setDeskripsi(editingPeriod.deskripsi || "");
      setIsActive(editingPeriod.isActive);
    } else {
      const today = getTodayWIB();
      const defaultAcademic = periodOptions[0] || DEFAULT_PERIODE;
      setNamaPeriode(`Evaluasi Pengajaran ${defaultAcademic}`);
      setPeriodeAkademik(defaultAcademic);
      setTanggalMulai(today);
      setTanggalSelesai(addDaysIso(today, 14));
      setDeskripsi(
        "Silakan isi kuesioner evaluasi pengajaran guru secara objektif, santun, dan konstruktif. Identitas Anda dijaga anonim."
      );
      setIsActive(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editingPeriod]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!namaPeriode.trim()) {
      toast.error("Nama periode evaluasi wajib diisi");
      return;
    }
    if (!tanggalMulai || !tanggalSelesai) {
      toast.error("Tanggal mulai dan tanggal selesai wajib diisi");
      return;
    }
    if (tanggalSelesai < tanggalMulai) {
      toast.error(
        "Tanggal selesai harus sama dengan atau setelah tanggal mulai"
      );
      return;
    }

    setSaving(true);
    try {
      const url = editingPeriod
        ? `/api/evaluations/periods/${editingPeriod.id}`
        : "/api/evaluations/periods";
      const method = editingPeriod ? "PUT" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          namaPeriode: namaPeriode.trim(),
          periodeAkademik: periodeAkademik.trim(),
          tanggalMulai,
          tanggalSelesai,
          deskripsi: deskripsi.trim() || null,
          isActive,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Gagal menyimpan periode evaluasi");
      }

      toast.success(
        editingPeriod
          ? "Periode evaluasi berhasil diperbarui"
          : "Periode evaluasi baru berhasil dibuat"
      );
      onOpenChange(false);
      onSaved();
    } catch (error: unknown) {
      const msg =
        error instanceof Error
          ? error.message
          : "Gagal menyimpan periode evaluasi";
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!saving) onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-lg rounded-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base font-bold text-slate-900">
            <CalendarDays className="w-4 h-4 text-indigo-600" />
            {editingPeriod
              ? "Ubah Periode Evaluasi Guru"
              : "Tambah Periode Evaluasi Guru"}
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            Atur jadwal pengisian kuesioner evaluasi pengajaran. Hanya satu
            periode yang dapat berstatus aktif pada satu waktu.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="eval-period-name" className="text-xs font-semibold">
              Nama Periode Evaluasi
            </Label>
            <Input
              id="eval-period-name"
              value={namaPeriode}
              onChange={(e) => setNamaPeriode(e.target.value)}
              placeholder="Contoh: Evaluasi Pengajaran Semester Genap 2025-2026"
              maxLength={160}
              required
              className="rounded-xl text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">Periode Akademik</Label>
            <Select
              value={periodeAkademik}
              onValueChange={(v) => {
                if (v) setPeriodeAkademik(v);
              }}
            >
              <SelectTrigger className="h-10 rounded-xl bg-slate-50 border-slate-200 text-xs cursor-pointer">
                <SelectValue placeholder="Pilih periode akademik" />
              </SelectTrigger>
              <SelectContent>
                {periodOptions.map((opt) => (
                  <SelectItem key={opt} value={opt}>
                    {opt}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label
                htmlFor="eval-period-start"
                className="text-xs font-semibold"
              >
                Tanggal Mulai (WIB)
              </Label>
              <Input
                id="eval-period-start"
                type="date"
                value={tanggalMulai}
                onChange={(e) => setTanggalMulai(e.target.value)}
                required
                className="rounded-xl font-mono text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <Label
                htmlFor="eval-period-end"
                className="text-xs font-semibold"
              >
                Tanggal Selesai (WIB)
              </Label>
              <Input
                id="eval-period-end"
                type="date"
                value={tanggalSelesai}
                min={tanggalMulai || undefined}
                onChange={(e) => setTanggalSelesai(e.target.value)}
                required
                className="rounded-xl font-mono text-xs"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="eval-period-desc" className="text-xs font-semibold">
              Pengantar untuk Siswa (Opsional)
            </Label>
            <Textarea
              id="eval-period-desc"
              value={deskripsi}
              onChange={(e) => setDeskripsi(e.target.value)}
              rows={3}
              maxLength={600}
              placeholder="Tuliskan arahan singkat bagi siswa saat mengisi evaluasi..."
              className="rounded-xl text-xs sm:text-sm resize-none"
            />
          </div>

          <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 cursor-pointer">
            <Checkbox
              checked={isActive}
              onCheckedChange={(checked) => setIsActive(Boolean(checked))}
              className="mt-0.5"
            />
            <div className="space-y-0.5">
              <span className="text-xs font-semibold text-slate-900 block">
                Jadikan periode evaluasi aktif saat ini
              </span>
              <span className="text-[11px] text-slate-500 block leading-relaxed">
                Mengaktifkan periode ini akan otomatis menutup periode lain yang
                sebelumnya aktif.
              </span>
            </div>
          </label>

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={saving}
              onClick={() => onOpenChange(false)}
              className="rounded-xl cursor-pointer"
            >
              Batal
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={saving}
              className="rounded-xl bg-[#1e3a8a] hover:bg-[#172554] text-white cursor-pointer"
            >
              {saving ? (
                <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5 mr-1.5" />
              )}
              {editingPeriod ? "Simpan Perubahan" : "Simpan Periode"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
