"use client";

import React from "react";
import {
  FileCheck2,
  FileSignature,
  Printer,
  RotateCcw,
  SlidersHorizontal,
} from "lucide-react";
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
  getSpTingkatLabel,
  getStatementTypeLabel,
  sanitizePoinInput,
  sanitizeThresholdInput,
  type StatementLetterType,
} from "@/lib/violations";

export interface ViolationRuleDraft {
  id?: string;
  kode?: string;
  namaPelanggaran?: string;
  kategori?: string;
  poinDefault?: number;
  deskripsiSanksi?: string;
}

export interface ViolationSpTargetStudent {
  studentId: string;
  namaLengkap: string;
  nis?: string;
  kelas: string;
  totalPoints: number;
}

export interface ViolationSpFormValues {
  tingkatSp: number;
  nomorSurat: string;
  tanggalTerbit: string;
  jenisPelanggaran: string;
  tingkatPelanggaran: "ringan" | "sedang" | "berat";
  tanggalSp1: string;
  tanggalSp2: string;
  tanggalEfektifKeluar: string;
  waliKelasNama: string;
  catatanMediasi: string;
}

export interface StatementFormValues {
  studentId: string;
  jenisPernyataan: StatementLetterType;
  tanggalSurat: string;
  tempatTanggalLahir: string;
  tahunPelajaran: string;
  waliKelasNama: string;
  catatan: string;
}

export interface ThresholdFormValues {
  PEMBINAAN_LISAN: string;
  SP_1: string;
  SP_2: string;
  SP_3: string;
}

interface ViolationRuleModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingRule: ViolationRuleDraft | null;
  onEditingRuleChange: (next: ViolationRuleDraft | null) => void;
  rulePoinInput: string;
  onRulePoinInputChange: (val: string) => void;
  submitting: boolean;
  onSubmit: (e: React.FormEvent) => void;
}

export function ViolationRuleModal({
  open,
  onOpenChange,
  editingRule,
  onEditingRuleChange,
  rulePoinInput,
  onRulePoinInputChange,
  submitting,
  onSubmit,
}: ViolationRuleModalProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md bg-white border border-slate-200">
        <DialogHeader>
          <DialogTitle className="text-base font-bold text-slate-900">
            {editingRule?.id
              ? "Edit Aturan Pelanggaran"
              : "Tambah Jenis Pelanggaran"}
          </DialogTitle>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-3 pt-2">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs">Kode Aturan</Label>
              <Input
                placeholder="Contoh: TATIB-08"
                value={editingRule?.kode || ""}
                onChange={(e) =>
                  onEditingRuleChange({ ...editingRule, kode: e.target.value })
                }
                className="text-xs"
                required
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Kategori</Label>
              <Select
                value={editingRule?.kategori || "Ringan"}
                onValueChange={(val) =>
                  onEditingRuleChange({
                    ...editingRule,
                    kategori: (val as "Ringan" | "Sedang" | "Berat") || "Ringan",
                  })
                }
              >
                <SelectTrigger className="text-xs">
                  <SelectValue>{(val) => val || "Ringan"}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Ringan" className="text-xs">
                    Ringan
                  </SelectItem>
                  <SelectItem value="Sedang" className="text-xs">
                    Sedang
                  </SelectItem>
                  <SelectItem value="Berat" className="text-xs">
                    Berat
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1">
            <Label className="text-xs">Nama Pelanggaran</Label>
            <Input
              placeholder="Contoh: Membawa barang terlarang..."
              value={editingRule?.namaPelanggaran || ""}
              onChange={(e) =>
                onEditingRuleChange({
                  ...editingRule,
                  namaPelanggaran: e.target.value,
                })
              }
              className="text-xs"
              required
            />
          </div>

          <div className="space-y-1">
            <Label className="text-xs">Bobot Poin Baku</Label>
            <Input
              type="text"
              inputMode="numeric"
              placeholder="1 sampai 100"
              value={rulePoinInput}
              onChange={(e) =>
                onRulePoinInputChange(sanitizePoinInput(e.target.value))
              }
              className="text-xs font-mono font-bold"
              required
            />
          </div>

          <div className="space-y-1">
            <Label className="text-xs">
              Arahan Tindakan Sanksi atau Pembinaan
            </Label>
            <Input
              placeholder="Contoh: Teguran lisan dan pemanggilan orang tua"
              value={editingRule?.deskripsiSanksi || ""}
              onChange={(e) =>
                onEditingRuleChange({
                  ...editingRule,
                  deskripsiSanksi: e.target.value,
                })
              }
              className="text-xs"
            />
          </div>

          <DialogFooter className="pt-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => onOpenChange(false)}
              className="cursor-pointer"
            >
              Batal
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={submitting}
              className="bg-[#0d1e38] hover:bg-[#162f54] text-white cursor-pointer"
            >
              {submitting ? "Menyimpan..." : "Simpan Aturan"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

interface ViolationIssueSpModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  targetStudent: ViolationSpTargetStudent | null;
  studentsOptions?: ViolationSpTargetStudent[];
  onSelectStudent?: (studentId: string) => void;
  form: ViolationSpFormValues;
  suggestedNumber: string;
  onTingkatChange: (tingkat: number) => void;
  onTanggalTerbitChange: (tanggal: string) => void;
  onFormPatch: (patch: Partial<ViolationSpFormValues>) => void;
  onResetSuggestedNumber: () => void;
  submitting: boolean;
  onSubmit: (e: React.FormEvent, openPrintAfter: boolean) => void;
}

export function ViolationIssueSpModal({
  open,
  onOpenChange,
  targetStudent,
  studentsOptions,
  onSelectStudent,
  form,
  suggestedNumber,
  onTingkatChange,
  onTanggalTerbitChange,
  onFormPatch,
  onResetSuggestedNumber,
  submitting,
  onSubmit,
}: ViolationIssueSpModalProps) {
  const isSp3 = form.tingkatSp === 3;
  const isCustomNumber =
    form.nomorSurat.trim() !== "" && form.nomorSurat.trim() !== suggestedNumber;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto bg-white border border-slate-200">
        <DialogHeader>
          <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
            <FileCheck2 className="w-5 h-5 text-rose-600" />
            <span>Terbitkan Surat Peringatan Resmi</span>
          </DialogTitle>
          {targetStudent ? (
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500">
              <span>
                Siswa: <strong className="text-slate-800">{targetStudent.namaLengkap}</strong> ({targetStudent.kelas})
              </span>
              <span className="h-3 w-px bg-slate-200" aria-hidden="true" />
              <span>
                Akumulasi:{" "}
                <strong className="text-rose-600">
                  {targetStudent.totalPoints} Poin
                </strong>
              </span>
            </div>
          ) : (
            <p className="text-xs text-slate-500">
              Pilih siswa dan lengkapi rincian Surat Peringatan resmi sekolah.
            </p>
          )}
        </DialogHeader>

        <form onSubmit={(e) => onSubmit(e, true)} className="space-y-3.5 pt-1 text-xs">
          {!targetStudent && studentsOptions && onSelectStudent && (
            <div className="space-y-1">
              <Label className="text-xs font-semibold">
                Siswa <span className="text-rose-500">*</span>
              </Label>
              <Select value="" onValueChange={(val) => val && onSelectStudent(val)}>
                <SelectTrigger className="text-xs">
                  <SelectValue placeholder="Pilih siswa..." />
                </SelectTrigger>
                <SelectContent className="max-h-56">
                  {studentsOptions.map((s) => (
                    <SelectItem key={s.studentId} value={s.studentId} className="text-xs">
                      {s.namaLengkap} ({s.kelas}, {s.totalPoints} Poin)
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Tingkat Surat Peringatan</Label>
              <Select
                value={String(form.tingkatSp)}
                onValueChange={(val) => onTingkatChange(Number(val) || 1)}
              >
                <SelectTrigger className="text-xs font-semibold">
                  <SelectValue>{(val) => getSpTingkatLabel(val || 1)}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="1" className="text-xs">
                    Surat Peringatan I (SP 1)
                  </SelectItem>
                  <SelectItem value="2" className="text-xs">
                    Surat Peringatan II (SP 2)
                  </SelectItem>
                  <SelectItem value="3" className="text-xs">
                    Surat Peringatan III (SP 3 dan Pengeluaran)
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold">Tanggal Terbit</Label>
              <Input
                type="date"
                value={form.tanggalTerbit}
                onChange={(e) => onTanggalTerbitChange(e.target.value)}
                className="text-xs"
              />
            </div>
          </div>

          {/* Nomor Surat Hybrid (Auto-Suggest + Editable) */}
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2">
              <Label className="text-xs font-semibold">
                Nomor Surat Resmi (Otomatis dan Dapat Diedit)
              </Label>
              {isCustomNumber && (
                <button
                  type="button"
                  onClick={onResetSuggestedNumber}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-blue-700 hover:underline cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  Pakai Saran
                </button>
              )}
            </div>
            <Input
              value={form.nomorSurat}
              onChange={(e) => onFormPatch({ nomorSurat: e.target.value })}
              placeholder={suggestedNumber}
              className="text-xs font-mono font-semibold"
              required
            />
            <p className="text-[11px] text-slate-500">
              {isSp3
                ? "Format agenda Kepala Sekolah dan TU. Sesuaikan nomor urut bila mengikuti buku agenda fisik."
                : "Format agenda BP dan BK. Sesuaikan nomor urut bila mengikuti buku agenda fisik."}
            </p>
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold">
              {isSp3 ? "Pelanggaran Utama (Kutipan Resmi)" : "Jenis Pelanggaran"}
            </Label>
            <Textarea
              rows={2}
              placeholder={
                isSp3
                  ? "Contoh: Melakukan tindak tawuran"
                  : "Otomatis terisi dari pelanggaran aktif siswa, dapat disesuaikan..."
              }
              value={form.jenisPelanggaran}
              onChange={(e) => onFormPatch({ jenisPelanggaran: e.target.value })}
              className="text-xs"
            />
          </div>

          {isSp3 ? (
            <div className="rounded-xl border border-rose-200/80 bg-rose-50/40 p-3 space-y-3">
              <p className="text-[11px] font-bold uppercase tracking-wider text-rose-700">
                Rincian Riwayat SP dan Keputusan Pengeluaran
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs">Tanggal SP 1 Sebelumnya</Label>
                  <Input
                    type="date"
                    value={form.tanggalSp1}
                    onChange={(e) => onFormPatch({ tanggalSp1: e.target.value })}
                    className="text-xs bg-white"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Tanggal SP 2 Sebelumnya</Label>
                  <Input
                    type="date"
                    value={form.tanggalSp2}
                    onChange={(e) => onFormPatch({ tanggalSp2: e.target.value })}
                    className="text-xs bg-white"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Terhitung Dikeluarkan Sejak Tanggal</Label>
                <Input
                  type="date"
                  value={form.tanggalEfektifKeluar}
                  onChange={(e) =>
                    onFormPatch({ tanggalEfektifKeluar: e.target.value })
                  }
                  className="text-xs bg-white"
                />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Tingkat Pelanggaran</Label>
                <Select
                  value={form.tingkatPelanggaran}
                  onValueChange={(val) => {
                    if (val === "ringan" || val === "sedang" || val === "berat") {
                      onFormPatch({ tingkatPelanggaran: val });
                    }
                  }}
                >
                  <SelectTrigger className="text-xs">
                    <SelectValue>
                      {(val) =>
                        val === "sedang"
                          ? "Tingkat Sedang"
                          : val === "berat"
                          ? "Tingkat Berat"
                          : "Tingkat Ringan"
                      }
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ringan" className="text-xs">
                      Tingkat Ringan
                    </SelectItem>
                    <SelectItem value="sedang" className="text-xs">
                      Tingkat Sedang
                    </SelectItem>
                    <SelectItem value="berat" className="text-xs">
                      Tingkat Berat
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Wali Kelas (Opsional)</Label>
                <Input
                  placeholder="Otomatis dari data kelas"
                  value={form.waliKelasNama}
                  onChange={(e) => onFormPatch({ waliKelasNama: e.target.value })}
                  className="text-xs"
                />
              </div>
            </div>
          )}

          {!isSp3 && (
            <div className="space-y-1">
              <Label className="text-xs">
                Catatan Mediasi Internal (Opsional, tidak dicetak di lembar surat)
              </Label>
              <Input
                placeholder="Contoh: Pemanggilan orang tua hari Senin pukul 09.00 WIB"
                value={form.catatanMediasi}
                onChange={(e) => onFormPatch({ catatanMediasi: e.target.value })}
                className="text-xs"
              />
            </div>
          )}

          <DialogFooter className="pt-2 flex flex-col-reverse sm:flex-row sm:justify-between gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => onOpenChange(false)}
              className="cursor-pointer"
            >
              Batal
            </Button>
            <div className="flex items-center gap-2 justify-end">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={submitting || !targetStudent}
                onClick={(e) => onSubmit(e, false)}
                className="cursor-pointer"
              >
                Simpan Saja
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={submitting || !targetStudent}
                className="bg-rose-600 hover:bg-rose-700 text-white gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                {submitting ? "Menerbitkan..." : "Terbitkan dan Cetak A4"}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

interface ViolationStatementModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  studentsOptions: ViolationSpTargetStudent[];
  form: StatementFormValues;
  onFormPatch: (patch: Partial<StatementFormValues>) => void;
  submitting: boolean;
  onSubmit: (e: React.FormEvent, openPrintAfter: boolean) => void;
}

export function ViolationStatementModal({
  open,
  onOpenChange,
  studentsOptions,
  form,
  onFormPatch,
  submitting,
  onSubmit,
}: ViolationStatementModalProps) {
  const isDo = form.jenisPernyataan === "DO";
  const selectedStudent = studentsOptions.find(
    (s) => s.studentId === form.studentId
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto bg-white border border-slate-200">
        <DialogHeader>
          <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
            <FileSignature
              className={`w-5 h-5 ${isDo ? "text-rose-600" : "text-amber-600"}`}
            />
            <span>
              {isDo
                ? "Terbitkan Surat Pernyataan Siap DO"
                : "Terbitkan Surat Pernyataan Pembinaan"}
            </span>
          </DialogTitle>
          <p className="text-xs text-slate-500">
            {isDo
              ? "Surat komitmen terakhir siswa bermaterai 10.000 dengan pengesahan Wks. Kesiswaan, Orang Tua, dan Kepala Sekolah."
              : "Surat pernyataan kesanggupan siswa mematuhi tata tertib sekolah serta sanksi SP 1, 2, dan 3."}
          </p>
        </DialogHeader>

        <form onSubmit={(e) => onSubmit(e, true)} className="space-y-3.5 pt-1 text-xs">
          <div className="space-y-1">
            <Label className="text-xs font-semibold">
              Siswa <span className="text-rose-500">*</span>
            </Label>
            <Select
              value={form.studentId}
              onValueChange={(val) => val && onFormPatch({ studentId: val })}
            >
              <SelectTrigger className="w-full text-xs">
                <SelectValue placeholder="Pilih siswa...">
                  {(val) => {
                    if (!val) return "Pilih siswa...";
                    const found = studentsOptions.find((s) => s.studentId === val);
                    return found
                      ? `${found.namaLengkap} (${found.kelas}, ${found.totalPoints} Poin)`
                      : "Pilih siswa...";
                  }}
                </SelectValue>
              </SelectTrigger>
              <SelectContent className="max-h-56">
                {studentsOptions.map((s) => (
                  <SelectItem key={s.studentId} value={s.studentId} className="text-xs">
                    {s.namaLengkap} ({s.kelas}, {s.totalPoints} Poin)
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Jenis Pernyataan</Label>
              <Select
                value={form.jenisPernyataan}
                onValueChange={(val) => {
                  if (val === "PEMBINAAN" || val === "DO") {
                    onFormPatch({ jenisPernyataan: val });
                  }
                }}
              >
                <SelectTrigger className="w-full text-xs font-semibold">
                  <SelectValue>
                    {(val) => getStatementTypeLabel(val || "PEMBINAAN")}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="PEMBINAAN" className="text-xs">
                    Surat Pernyataan Pembinaan (Siap SP 1, 2, dan 3)
                  </SelectItem>
                  <SelectItem value="DO" className="text-xs">
                    Surat Pernyataan Siap DO (Sanksi Berat)
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold">Tanggal Surat</Label>
              <Input
                type="date"
                value={form.tanggalSurat}
                onChange={(e) => onFormPatch({ tanggalSurat: e.target.value })}
                className="text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs">Tempat dan Tanggal Lahir (Opsional)</Label>
              <Input
                placeholder="Contoh: Tangerang, 14 Mei 2009"
                value={form.tempatTanggalLahir}
                onChange={(e) =>
                  onFormPatch({ tempatTanggalLahir: e.target.value })
                }
                className="text-xs"
              />
              <p className="text-[10.5px] text-slate-400">
                Jika kosong, tercetak garis titik-titik siap tulis tangan.
              </p>
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Tahun Pelajaran</Label>
              <Input
                placeholder="Contoh: 2025/2026"
                value={form.tahunPelajaran}
                onChange={(e) => onFormPatch({ tahunPelajaran: e.target.value })}
                className="text-xs font-mono"
              />
            </div>
          </div>

          {!isDo && (
            <div className="space-y-1">
              <Label className="text-xs">Nama Wali Kelas atau BP (Opsional)</Label>
              <Input
                placeholder="Otomatis mengikuti wali kelas siswa"
                value={form.waliKelasNama}
                onChange={(e) => onFormPatch({ waliKelasNama: e.target.value })}
                className="text-xs"
              />
            </div>
          )}

          <div className="space-y-1">
            <Label className="text-xs">Catatan Arsip Internal (Opsional)</Label>
            <Input
              placeholder="Tidak dicetak di lembar surat, hanya untuk catatan arsip"
              value={form.catatan}
              onChange={(e) => onFormPatch({ catatan: e.target.value })}
              className="text-xs"
            />
          </div>

          {selectedStudent && (
            <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-[11px] text-slate-600">
              Identitas <strong>{selectedStudent.namaLengkap}</strong>, NIS{" "}
              <span className="font-mono">{selectedStudent.nis || "-"}</span>, jenis kelamin, dan
              tahun pelajaran akan terisi otomatis pada lembar cetak A4.
            </div>
          )}

          <DialogFooter className="pt-2 flex flex-col-reverse sm:flex-row sm:justify-between gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => onOpenChange(false)}
              className="cursor-pointer"
            >
              Batal
            </Button>
            <div className="flex items-center gap-2 justify-end">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={submitting || !form.studentId}
                onClick={(e) => onSubmit(e, false)}
                className="cursor-pointer"
              >
                Simpan Saja
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={submitting || !form.studentId}
                className={`${
                  isDo
                    ? "bg-rose-600 hover:bg-rose-700"
                    : "bg-[#0d1e38] hover:bg-[#162f54]"
                } text-white gap-1.5 cursor-pointer`}
              >
                <Printer className="w-3.5 h-3.5" />
                {submitting ? "Menerbitkan..." : "Terbitkan dan Cetak A4"}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

interface ViolationThresholdModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  thresholdForm: ThresholdFormValues;
  onThresholdFormChange: React.Dispatch<
    React.SetStateAction<ThresholdFormValues>
  >;
  savingThresholds: boolean;
  onSaveThresholds: (resetToDefault: boolean) => void;
}

export function ViolationThresholdModal({
  open,
  onOpenChange,
  thresholdForm,
  onThresholdFormChange,
  savingThresholds,
  onSaveThresholds,
}: ViolationThresholdModalProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md bg-white border border-slate-200">
        <DialogHeader>
          <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-[#0d1e38]" />
            <span>Atur Ambang Batas Meter Poin</span>
          </DialogTitle>
          <p className="text-xs text-slate-500">
            Sesuaikan batas akumulasi poin untuk pembinaan lisan dan penerbitan
            SP 1, SP 2, serta SP 3.
          </p>
        </DialogHeader>

        <div className="grid grid-cols-2 gap-3 py-2">
          <div className="space-y-1">
            <Label className="text-xs font-semibold">Pembinaan Lisan</Label>
            <Input
              type="text"
              inputMode="numeric"
              value={thresholdForm.PEMBINAAN_LISAN}
              onChange={(e) =>
                onThresholdFormChange((prev) => ({
                  ...prev,
                  PEMBINAAN_LISAN: sanitizeThresholdInput(e.target.value),
                }))
              }
              className="h-9 text-xs font-mono font-bold"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs font-semibold">Batas SP 1</Label>
            <Input
              type="text"
              inputMode="numeric"
              value={thresholdForm.SP_1}
              onChange={(e) =>
                onThresholdFormChange((prev) => ({
                  ...prev,
                  SP_1: sanitizeThresholdInput(e.target.value),
                }))
              }
              className="h-9 text-xs font-mono font-bold"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs font-semibold">Batas SP 2</Label>
            <Input
              type="text"
              inputMode="numeric"
              value={thresholdForm.SP_2}
              onChange={(e) =>
                onThresholdFormChange((prev) => ({
                  ...prev,
                  SP_2: sanitizeThresholdInput(e.target.value),
                }))
              }
              className="h-9 text-xs font-mono font-bold"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs font-semibold">
              Batas SP 3 (Maks. Meter)
            </Label>
            <Input
              type="text"
              inputMode="numeric"
              value={thresholdForm.SP_3}
              onChange={(e) =>
                onThresholdFormChange((prev) => ({
                  ...prev,
                  SP_3: sanitizeThresholdInput(e.target.value),
                }))
              }
              className="h-9 text-xs font-mono font-bold"
            />
          </div>
        </div>

        <DialogFooter className="flex flex-col-reverse sm:flex-row sm:justify-between gap-2 pt-2">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={savingThresholds}
            onClick={() => onSaveThresholds(true)}
            className="text-xs text-slate-600 hover:text-slate-900 gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Default (30-50-75-100)
          </Button>
          <div className="flex items-center gap-2 justify-end">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={savingThresholds}
              onClick={() => onOpenChange(false)}
              className="cursor-pointer"
            >
              Batal
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={savingThresholds}
              onClick={() => onSaveThresholds(false)}
              className="bg-[#0d1e38] hover:bg-[#162f54] text-white cursor-pointer"
            >
              {savingThresholds ? "Menyimpan..." : "Simpan Ambang"}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
