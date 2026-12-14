"use client";

import { useEffect, useId, useState } from "react";
import { Upload, Loader2, FileText, Trash2, Download } from "lucide-react";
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
import {
  LMS_ACCEPT_ATTRIBUTE,
  LMS_ASSIGNMENT_STATUSES,
  LMS_MAX_FILE_BYTES,
  formatFileSize,
  isoToWibDateAndTime,
  parseWibInputToIso,
  type LmsAssignmentDto,
  type LmsAssignmentStatus,
  type LmsStorageProvider,
  type LmsTeachingScopeItem,
} from "@/lib/lms";

interface LmsAssignmentFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingAssignment: LmsAssignmentDto | null;
  activePeriode: string;
  teachingScope: LmsTeachingScopeItem[];
  defaultMapel?: string;
  defaultKelas?: string;
  onSaved: () => void;
}

function getDefaultDeadlineWib(): { date: string; time: string } {
  const future = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const { date } = isoToWibDateAndTime(future.toISOString());
  return { date, time: "23:59" };
}

export function LmsAssignmentFormDialog({
  open,
  onOpenChange,
  editingAssignment,
  activePeriode,
  teachingScope,
  defaultMapel,
  defaultKelas,
  onSaved,
}: LmsAssignmentFormDialogProps) {
  const idPrefix = useId();
  const [judul, setJudul] = useState("");
  const [instruksi, setInstruksi] = useState("");
  const [kelas, setKelas] = useState("");
  const [mapel, setMapel] = useState("");
  const [deadlineDate, setDeadlineDate] = useState("");
  const [deadlineTime, setDeadlineTime] = useState("23:59");
  const [skorMaksimal, setSkorMaksimal] = useState("100");
  const [izinkanTerlambat, setIzinkanTerlambat] = useState(false);
  const [status, setStatus] = useState<LmsAssignmentStatus>("Aktif");
  const [lampiranUrl, setLampiranUrl] = useState<string | null>(null);
  const [lampiranNama, setLampiranNama] = useState<string | null>(null);
  const [lampiranSize, setLampiranSize] = useState<number | null>(null);
  const [lampiranProvider, setLampiranProvider] =
    useState<LmsStorageProvider | null>(null);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  const uniqueClasses = Array.from(
    new Set(teachingScope.map((s) => s.kelas))
  ).sort((a, b) => a.localeCompare(b, "id", { numeric: true }));

  const mapelsForSelectedClass = Array.from(
    new Set(
      teachingScope
        .filter((s) => !kelas || s.kelas === kelas)
        .map((s) => s.mapel)
    )
  ).sort((a, b) => a.localeCompare(b, "id"));

  const hasSubmissions = Boolean(
    editingAssignment && (editingAssignment.submittedCount || 0) > 0
  );

  useEffect(() => {
    if (!open) return;
    if (editingAssignment) {
      setJudul(editingAssignment.judul);
      setInstruksi(editingAssignment.instruksi);
      setKelas(editingAssignment.kelas);
      setMapel(editingAssignment.mapel);
      const wibParts = isoToWibDateAndTime(editingAssignment.batasWaktu);
      setDeadlineDate(wibParts.date);
      setDeadlineTime(wibParts.time);
      setSkorMaksimal(String(editingAssignment.skorMaksimal));
      setIzinkanTerlambat(editingAssignment.izinkanTerlambat);
      setStatus(editingAssignment.status);
      setLampiranUrl(editingAssignment.lampiranUrl);
      setLampiranNama(editingAssignment.lampiranNama);
      setLampiranSize(editingAssignment.lampiranSize);
      setLampiranProvider(editingAssignment.lampiranStorageProvider);
    } else {
      const defaultPair =
        teachingScope.find(
          (s) =>
            (!defaultMapel || s.mapel === defaultMapel) &&
            (!defaultKelas || s.kelas === defaultKelas)
        ) ||
        teachingScope.find((s) => defaultMapel && s.mapel === defaultMapel) ||
        teachingScope[0];
      const defDeadline = getDefaultDeadlineWib();
      setJudul("");
      setInstruksi("");
      setKelas(defaultPair?.kelas || "");
      setMapel(defaultPair?.mapel || defaultMapel || "");
      setDeadlineDate(defDeadline.date);
      setDeadlineTime(defDeadline.time);
      setSkorMaksimal("100");
      setIzinkanTerlambat(false);
      setStatus("Aktif");
      setLampiranUrl(null);
      setLampiranNama(null);
      setLampiranSize(null);
      setLampiranProvider(null);
    }
  }, [open, editingAssignment, teachingScope, defaultMapel, defaultKelas]);

  const handleClassChange = (nextKelas: string) => {
    setKelas(nextKelas);
    const validMapels = teachingScope
      .filter((s) => s.kelas === nextKelas)
      .map((s) => s.mapel);
    if (validMapels.length > 0 && !validMapels.includes(mapel)) {
      setMapel(validMapels[0]);
    }
  };

  const handleAttachmentUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (file.size > LMS_MAX_FILE_BYTES) {
      toast.error("Ukuran berkas lampiran maksimal 4 MB");
      return;
    }

    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("purpose", "assignment");
      fd.append("file", file);
      const res = await fetch("/api/lms/upload", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Gagal mengunggah berkas lampiran tugas");
        return;
      }
      setLampiranUrl(data.fileUrl);
      setLampiranNama(data.fileName);
      setLampiranSize(data.fileSize);
      setLampiranProvider(data.storageProvider);
      toast.success("Berkas lampiran tugas berhasil diunggah");
    } catch {
      toast.error("Terjadi gangguan jaringan saat mengunggah berkas");
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!judul.trim() || !instruksi.trim()) {
      toast.error("Judul dan instruksi tugas wajib diisi");
      return;
    }
    if (!kelas || !mapel) {
      toast.error("Kelas dan mata pelajaran wajib dipilih");
      return;
    }

    const batasWaktuIso = parseWibInputToIso(deadlineDate, deadlineTime);
    if (!batasWaktuIso) {
      toast.error("Tanggal dan jam tenggat waktu WIB tidak valid");
      return;
    }

    const skorNum = Number(skorMaksimal);
    if (!Number.isInteger(skorNum) || skorNum < 1 || skorNum > 1000) {
      toast.error("Skor maksimal harus bilangan bulat antara 1 sampai 1000");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        judul: judul.trim(),
        instruksi: instruksi.trim(),
        kelas,
        mapel,
        periode: editingAssignment?.periode || activePeriode,
        batasWaktu: batasWaktuIso,
        izinkanTerlambat,
        skorMaksimal: skorNum,
        lampiranUrl,
        lampiranNama,
        lampiranSize,
        lampiranStorageProvider: lampiranUrl ? lampiranProvider || "LOCAL" : null,
        status,
      };

      const url = editingAssignment
        ? `/api/lms/assignments/${editingAssignment.id}`
        : "/api/lms/assignments";
      const method = editingAssignment ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Gagal menyimpan tugas LMS");
        return;
      }

      toast.success(
        editingAssignment
          ? "Tugas pembelajaran berhasil diperbarui"
          : "Tugas pembelajaran berhasil dibuat"
      );
      onOpenChange(false);
      onSaved();
    } catch {
      toast.error("Gagal menghubungi server saat menyimpan tugas");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!saving && !uploading) onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-2xl rounded-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-base sm:text-lg font-bold text-slate-900">
            {editingAssignment
              ? "Ubah Tugas Pembelajaran"
              : "Buat Tugas Pembelajaran Baru"}
          </DialogTitle>
          <DialogDescription className="text-xs sm:text-sm text-slate-500">
            Tetapkan instruksi pengerjaan, batas waktu WIB, serta ketentuan
            pengumpulan tugas bagi siswa.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 mt-1">
          <div className="space-y-1.5">
            <Label htmlFor={`${idPrefix}-judul`} className="text-xs font-semibold text-slate-700">
              Judul Tugas <span className="text-rose-500">*</span>
            </Label>
            <Input
              id={`${idPrefix}-judul`}
              name="judul"
              required
              maxLength={200}
              value={judul}
              onChange={(e) => setJudul(e.target.value)}
              placeholder="Contoh: Tugas Praktikum Perhitungan Gaya Angkat"
              className="rounded-xl h-10 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Kelas Tujuan <span className="text-rose-500">*</span>
              </Label>
              <Select
                value={kelas}
                disabled={hasSubmissions}
                onValueChange={(v) => handleClassChange(v || "")}
              >
                <SelectTrigger className="h-10 rounded-xl bg-slate-50 border-slate-200 text-xs sm:text-sm cursor-pointer">
                  <SelectValue placeholder="Pilih kelas" />
                </SelectTrigger>
                <SelectContent>
                  {uniqueClasses.map((cls) => (
                    <SelectItem key={cls} value={cls}>
                      Kelas {cls}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Mata Pelajaran <span className="text-rose-500">*</span>
              </Label>
              <Select
                value={mapel}
                disabled={hasSubmissions}
                onValueChange={(v) => setMapel(v || "")}
              >
                <SelectTrigger className="h-10 rounded-xl bg-slate-50 border-slate-200 text-xs sm:text-sm cursor-pointer">
                  <SelectValue placeholder="Pilih mata pelajaran" />
                </SelectTrigger>
                <SelectContent>
                  {mapelsForSelectedClass.map((mp) => (
                    <SelectItem key={mp} value={mp}>
                      {mp}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {hasSubmissions && (
            <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
              Kelas dan mata pelajaran dikunci karena sudah ada siswa yang
              mengumpulkan jawaban pada tugas ini.
            </p>
          )}

          <div className="space-y-1.5">
            <Label htmlFor={`${idPrefix}-ins`} className="text-xs font-semibold text-slate-700">
              Instruksi Pengerjaan <span className="text-rose-500">*</span>
            </Label>
            <Textarea
              id={`${idPrefix}-ins`}
              name="instruksi"
              required
              rows={4}
              maxLength={10000}
              value={instruksi}
              onChange={(e) => setInstruksi(e.target.value)}
              placeholder="Tuliskan langkah pengerjaan, format berkas yang diminta, dan kriteria penilaian tugas..."
              className="rounded-xl text-sm leading-relaxed"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor={`${idPrefix}-date`} className="text-xs font-semibold text-slate-700">
                Tanggal Tenggat (WIB) <span className="text-rose-500">*</span>
              </Label>
              <Input
                id={`${idPrefix}-date`}
                name="deadlineDate"
                type="date"
                required
                value={deadlineDate}
                onChange={(e) => setDeadlineDate(e.target.value)}
                className="rounded-xl h-10 text-sm font-mono tabular-nums"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={`${idPrefix}-time`} className="text-xs font-semibold text-slate-700">
                Jam Tenggat (WIB) <span className="text-rose-500">*</span>
              </Label>
              <Input
                id={`${idPrefix}-time`}
                name="deadlineTime"
                type="time"
                required
                value={deadlineTime}
                onChange={(e) => setDeadlineTime(e.target.value)}
                className="rounded-xl h-10 text-sm font-mono tabular-nums"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={`${idPrefix}-score`} className="text-xs font-semibold text-slate-700">
                Skor Maksimal <span className="text-rose-500">*</span>
              </Label>
              <Input
                id={`${idPrefix}-score`}
                name="skorMaksimal"
                type="number"
                inputMode="numeric"
                min={1}
                max={1000}
                required
                value={skorMaksimal}
                onChange={(e) => setSkorMaksimal(e.target.value)}
                className="rounded-xl h-10 text-sm font-mono tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-slate-700">
                Status Tugas
              </Label>
              <Select
                value={status}
                onValueChange={(v) =>
                  setStatus((v as LmsAssignmentStatus) || "Aktif")
                }
              >
                <SelectTrigger className="h-10 rounded-xl bg-slate-50 border-slate-200 text-xs sm:text-sm cursor-pointer">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {LMS_ASSIGNMENT_STATUSES.map((st) => (
                    <SelectItem key={st} value={st}>
                      {st}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 sm:mt-6">
              <Checkbox
                id={`${idPrefix}-late`}
                checked={izinkanTerlambat}
                onCheckedChange={(checked) =>
                  setIzinkanTerlambat(Boolean(checked))
                }
                className="mt-0.5 cursor-pointer"
              />
              <Label
                htmlFor={`${idPrefix}-late`}
                className="text-xs font-medium text-slate-700 leading-snug cursor-pointer"
              >
                Izinkan pengumpulan terlambat setelah melewati tenggat waktu WIB
              </Label>
            </div>
          </div>

          <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-slate-800">
                  Berkas Lembar Soal atau Lampiran (Opsional)
                </p>
                <p
                  id={`${idPrefix}-att-help`}
                  className="text-[11px] text-slate-500 mt-0.5"
                >
                  Format: PDF, DOC, DOCX, PPT, PPTX, XLS, XLSX, JPG, PNG.
                  Maksimal 4 MB.
                </p>
              </div>
              <label className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-700 transition-colors cursor-pointer">
                {uploading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                <span>{uploading ? "Mengunggah..." : "Unggah Lampiran"}</span>
                <input
                  type="file"
                  accept={LMS_ACCEPT_ATTRIBUTE}
                  aria-describedby={`${idPrefix}-att-help`}
                  disabled={uploading}
                  onChange={handleAttachmentUpload}
                  className="sr-only"
                />
              </label>
            </div>

            {lampiranUrl && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-blue-200 bg-white px-3 py-2">
                <div className="flex items-center gap-2 min-w-0">
                  <FileText className="h-4 w-4 text-[#1e3a8a] shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-800 truncate">
                      {lampiranNama || "Lampiran tugas"}
                    </p>
                    <p className="text-[11px] font-mono tabular-nums text-slate-500">
                      {formatFileSize(lampiranSize)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <a
                    href={lampiranUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="h-3 w-3" />
                    Unduh
                  </a>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    onClick={() => {
                      setLampiranUrl(null);
                      setLampiranNama(null);
                      setLampiranSize(null);
                      setLampiranProvider(null);
                    }}
                    aria-label="Hapus lampiran tugas"
                    className="text-rose-600 hover:bg-rose-50 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            )}
          </div>

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={saving || uploading}
              onClick={() => onOpenChange(false)}
              className="rounded-xl cursor-pointer"
            >
              Batal
            </Button>
            <Button
              type="submit"
              disabled={saving || uploading}
              className="rounded-xl bg-[#1e3a8a] hover:bg-[#172554] text-white cursor-pointer"
            >
              {saving && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
              {editingAssignment ? "Simpan Perubahan" : "Terbitkan Tugas"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
