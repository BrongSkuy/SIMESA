"use client";

import React, { useEffect, useState } from "react";
import { Home, Printer, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  getLocalIsoDate,
  type HomeVisitLetterItem,
  type HomeVisitStatus,
} from "@/lib/counseling";

export interface HomeVisitStudentOption {
  id: string;
  namaLengkap: string;
  nis: string;
  kelas: string;
}

interface HomeVisitModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  studentsList: HomeVisitStudentOption[];
  defaultStudentId?: string;
  editingVisit?: HomeVisitLetterItem | null;
  onSaved: (saved: HomeVisitLetterItem, openPrintAfter: boolean) => void;
}

export function HomeVisitModal({
  open,
  onOpenChange,
  studentsList,
  defaultStudentId,
  editingVisit,
  onSaved,
}: HomeVisitModalProps) {
  const isEditing = Boolean(editingVisit?.id);
  const [studentId, setStudentId] = useState("");
  const [tanggal, setTanggal] = useState(getLocalIsoDate());
  const [statusKunjungan, setStatusKunjungan] = useState<HomeVisitStatus>("Dijadwalkan");
  const [waliKelasNama, setWaliKelasNama] = useState("");
  const [namaOrangTua, setNamaOrangTua] = useState("");
  const [pekerjaanOrangTua, setPekerjaanOrangTua] = useState("");
  const [teleponOrangTua, setTeleponOrangTua] = useState("");
  const [alamatRumah, setAlamatRumah] = useState("");
  const [tujuanKunjungan, setTujuanKunjungan] = useState("");
  const [hasilWawancara, setHasilWawancara] = useState("");
  const [kesimpulan, setKesimpulan] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingVisit) {
      setStudentId(editingVisit.studentId);
      setTanggal(editingVisit.tanggal || getLocalIsoDate());
      setStatusKunjungan(editingVisit.statusKunjungan || "Dijadwalkan");
      setWaliKelasNama(editingVisit.waliKelasNama || "");
      setNamaOrangTua(editingVisit.namaOrangTua || "");
      setPekerjaanOrangTua(editingVisit.pekerjaanOrangTua || "");
      setTeleponOrangTua(editingVisit.teleponOrangTua || "");
      setAlamatRumah(editingVisit.alamatRumah || "");
      setTujuanKunjungan(editingVisit.tujuanKunjungan || "");
      setHasilWawancara(editingVisit.hasilWawancara || "");
      setKesimpulan(editingVisit.kesimpulan || "");
    } else {
      setStudentId(defaultStudentId || "");
      setTanggal(getLocalIsoDate());
      setStatusKunjungan("Dijadwalkan");
      setWaliKelasNama("");
      setNamaOrangTua("");
      setPekerjaanOrangTua("");
      setTeleponOrangTua("");
      setAlamatRumah("");
      setTujuanKunjungan("");
      setHasilWawancara("");
      setKesimpulan("");
    }
  }, [open, editingVisit, defaultStudentId]);

  const handleSave = async (openPrintAfter: boolean) => {
    if (!studentId) {
      toast.error("Silakan pilih siswa terlebih dahulu");
      return;
    }

    setSubmitting(true);
    try {
      const payload = isEditing
        ? {
            id: editingVisit!.id,
            tanggal,
            statusKunjungan,
            waliKelasNama,
            namaOrangTua,
            pekerjaanOrangTua,
            teleponOrangTua,
            alamatRumah,
            tujuanKunjungan,
            hasilWawancara,
            kesimpulan,
          }
        : {
            studentId,
            tanggal,
            statusKunjungan,
            waliKelasNama,
            namaOrangTua,
            pekerjaanOrangTua,
            teleponOrangTua,
            alamatRumah,
            tujuanKunjungan,
            hasilWawancara,
            kesimpulan,
          };

      const res = await fetch("/api/counseling/home-visits", {
        method: isEditing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Gagal menyimpan laporan kunjungan rumah");
      }

      toast.success(
        isEditing
          ? "Laporan kunjungan rumah berhasil diperbarui"
          : "Laporan kunjungan rumah berhasil disimpan"
      );
      onOpenChange(false);
      onSaved(json as HomeVisitLetterItem, openPrintAfter);
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : "Gagal menyimpan laporan kunjungan rumah"
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto bg-white border border-slate-200">
        <DialogHeader>
          <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-teal-500/10 text-teal-700">
              <Home className="w-4 h-4" />
            </div>
            <span>
              {isEditing
                ? "Perbarui Laporan Kunjungan Rumah"
                : "Buat Laporan Kunjungan Rumah"}
            </span>
          </DialogTitle>
          <p className="text-xs text-slate-500">
            Kolom orang tua dan hasil wawancara boleh dikosongkan dulu untuk mencetak blangko siap bawa ke lapangan.
          </p>
        </DialogHeader>

        <div className="space-y-4 pt-1 text-xs">
          {/* Siswa, Tanggal & Status */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-6 space-y-1">
              <Label className="text-xs font-semibold">
                Siswa <span className="text-rose-500">*</span>
              </Label>
              <Select
                value={studentId}
                onValueChange={(val) => {
                  if (val) setStudentId(val);
                }}
                disabled={isEditing}
              >
                <SelectTrigger className="w-full h-9 text-xs">
                  <SelectValue placeholder="Pilih siswa...">
                    {(val) => {
                      if (!val) return "Pilih siswa...";
                      const found = studentsList.find((s) => s.id === val);
                      if (found) {
                        return `${found.namaLengkap} (${found.kelas})`;
                      }
                      if (editingVisit?.studentName) {
                        return `${editingVisit.studentName} (${editingVisit.studentKelas || "-"})`;
                      }
                      return "Pilih siswa...";
                    }}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent className="max-h-56">
                  {studentsList.map((s) => (
                    <SelectItem key={s.id} value={s.id} className="text-xs">
                      {s.namaLengkap} | Kelas {s.kelas} | NIS {s.nis}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="sm:col-span-3 space-y-1">
              <Label className="text-xs font-semibold">Tanggal</Label>
              <Input
                type="date"
                value={tanggal}
                onChange={(e) => setTanggal(e.target.value)}
                className="h-9 text-xs"
              />
            </div>

            <div className="sm:col-span-3 space-y-1">
              <Label className="text-xs font-semibold">Status</Label>
              <Select
                value={statusKunjungan}
                onValueChange={(val) => {
                  if (val === "Dijadwalkan" || val === "Terlaksana") {
                    setStatusKunjungan(val);
                  }
                }}
              >
                <SelectTrigger className="w-full h-9 text-xs">
                  <SelectValue>{(val) => val || "Dijadwalkan"}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Dijadwalkan" className="text-xs">
                    Dijadwalkan
                  </SelectItem>
                  <SelectItem value="Terlaksana" className="text-xs">
                    Terlaksana
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Identitas Orang Tua & Wali Kelas */}
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 space-y-3">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Identitas Orang Tua dan Wali Kelas (Opsional untuk Blangko)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Nama Orang Tua atau Wali</Label>
                <Input
                  placeholder="Kosongkan jika ingin diisi tulis tangan"
                  value={namaOrangTua}
                  onChange={(e) => setNamaOrangTua(e.target.value)}
                  className="h-8.5 text-xs bg-white"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Pekerjaan Orang Tua</Label>
                <Input
                  placeholder="Contoh: Karyawan Swasta"
                  value={pekerjaanOrangTua}
                  onChange={(e) => setPekerjaanOrangTua(e.target.value)}
                  className="h-8.5 text-xs bg-white"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Nomor Telepon atau HP</Label>
                <Input
                  placeholder="Contoh: 0812-xxxx-xxxx"
                  value={teleponOrangTua}
                  onChange={(e) => setTeleponOrangTua(e.target.value)}
                  className="h-8.5 text-xs bg-white"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Nama Wali Kelas (Otomatis dari Kelas)</Label>
                <Input
                  placeholder="Biarkan kosong untuk ikut data kelas"
                  value={waliKelasNama}
                  onChange={(e) => setWaliKelasNama(e.target.value)}
                  className="h-8.5 text-xs bg-white"
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Alamat Rumah</Label>
              <Input
                placeholder="Alamat lengkap rumah siswa"
                value={alamatRumah}
                onChange={(e) => setAlamatRumah(e.target.value)}
                className="h-8.5 text-xs bg-white"
              />
            </div>
          </div>

          {/* Narasi Kunjungan Rumah */}
          <div className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Tujuan Kunjungan Rumah</Label>
              <Textarea
                rows={2}
                placeholder="Contoh: Koordinasi dengan orang tua terkait ketidakhadiran dan pembinaan disiplin siswa..."
                value={tujuanKunjungan}
                onChange={(e) => setTujuanKunjungan(e.target.value)}
                className="text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Hasil Wawancara</Label>
              <Textarea
                rows={3}
                placeholder="Isi setelah kunjungan selesai, atau biarkan kosong untuk blangko lapangan..."
                value={hasilWawancara}
                onChange={(e) => setHasilWawancara(e.target.value)}
                className="text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Kesimpulan</Label>
              <Textarea
                rows={2}
                placeholder="Kesepakatan pembinaan dan tindak lanjut bersama orang tua..."
                value={kesimpulan}
                onChange={(e) => setKesimpulan(e.target.value)}
                className="text-xs"
              />
            </div>
          </div>
        </div>

        <DialogFooter className="pt-3 border-t border-slate-100 flex flex-col-reverse sm:flex-row sm:justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={submitting}
            onClick={() => onOpenChange(false)}
            className="cursor-pointer"
          >
            Batal
          </Button>
          <div className="flex items-center gap-2 justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={submitting}
              onClick={() => handleSave(false)}
              className="gap-1.5 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              {submitting ? "Menyimpan..." : "Simpan Arsip"}
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={submitting}
              onClick={() => handleSave(true)}
              className="bg-teal-700 hover:bg-teal-800 text-white gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              {submitting ? "Menyimpan..." : "Simpan dan Cetak A4"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
