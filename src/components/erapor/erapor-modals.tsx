"use client";

import React from "react";
import { Loader2, Plus, Printer, Save, Send, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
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
import type { ClassReportSummaryItem } from "@/lib/erapor";
import type { EraporEkskulItem } from "@/lib/erapor-utils";
import { cn } from "@/lib/utils";

export interface EraporKelasOption {
  id: string;
  namaKelas: string;
  tingkat: string;
  waliKelas?: string | null;
}

export interface EraporNoteFormState {
  catatanWaliKelas: string;
  ekskulList: EraporEkskulItem[];
  statusRapor: "Draf" | "Disahkan" | "Diterbitkan";
}

interface EraporBulkPrintModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedKelas: string;
  kelasList: EraporKelasOption[];
  bulkScope: "current" | "selected" | "all";
  onBulkScopeChange: (scope: "current" | "selected" | "all") => void;
  bulkSelectedClasses: string[];
  onBulkSelectedClassesChange: (classes: string[]) => void;
  bulkStatusRapor: string;
  onBulkStatusRaporChange: (status: string) => void;
  bulkKetuntasan: string;
  onBulkKetuntasanChange: (ketuntasan: string) => void;
  bulkSortBy: string;
  onBulkSortByChange: (sortBy: string) => void;
  loadingBulkPrint: boolean;
  onExecuteBulkPrint: () => void;
}

export function EraporBulkPrintModal({
  open,
  onOpenChange,
  selectedKelas,
  kelasList,
  bulkScope,
  onBulkScopeChange,
  bulkSelectedClasses,
  onBulkSelectedClassesChange,
  bulkStatusRapor,
  onBulkStatusRaporChange,
  bulkKetuntasan,
  onBulkKetuntasanChange,
  bulkSortBy,
  onBulkSortByChange,
  loadingBulkPrint,
  onExecuteBulkPrint,
}: EraporBulkPrintModalProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Printer className="w-4 h-4 text-blue-600" />
            Cetak Semua E-Rapor (Massal)
          </DialogTitle>
          <DialogDescription className="text-xs">
            Pilih cakupan kelas dan filter siswa yang lembar rapornya akan
            dicetak berurutan dalam satu dokumen.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2 text-xs">
          <div className="space-y-2">
            <Label className="text-xs font-semibold block">
              Cakupan Kelas yang Dicetak
            </Label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                disabled={!selectedKelas || selectedKelas === "ALL"}
                onClick={() => onBulkScopeChange("current")}
                className={cn(
                  "p-2.5 rounded-xl border text-left transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed",
                  bulkScope === "current"
                    ? "bg-blue-50 border-blue-500 text-blue-900 font-semibold"
                    : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                )}
              >
                <p className="text-xs font-semibold">Kelas Terpilih</p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {selectedKelas && selectedKelas !== "ALL"
                    ? `Hanya Kelas ${selectedKelas}`
                    : "Pilih 1 kelas dulu"}
                </p>
              </button>

              <button
                type="button"
                onClick={() => onBulkScopeChange("selected")}
                className={cn(
                  "p-2.5 rounded-xl border text-left transition-all cursor-pointer",
                  bulkScope === "selected"
                    ? "bg-blue-50 border-blue-500 text-blue-900 font-semibold"
                    : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                )}
              >
                <p className="text-xs font-semibold">Pilih Kelas</p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Pilih beberapa kelas
                </p>
              </button>

              <button
                type="button"
                onClick={() => onBulkScopeChange("all")}
                className={cn(
                  "p-2.5 rounded-xl border text-left transition-all cursor-pointer",
                  bulkScope === "all"
                    ? "bg-blue-50 border-blue-500 text-blue-900 font-semibold"
                    : "bg-white border-slate-200 text-slate-600 hover:bg-slate-50"
                )}
              >
                <p className="text-xs font-semibold">Seluruh Kelas</p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Semua ({kelasList.length} kelas)
                </p>
              </button>
            </div>

            {bulkScope === "selected" && (
              <div className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
                <p className="text-[11px] font-medium text-slate-600">
                  Centang kelas yang ingin dicetak:
                </p>
                <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto pr-1">
                  {kelasList.map((cls) => {
                    const checked = bulkSelectedClasses.includes(cls.namaKelas);
                    return (
                      <label
                        key={cls.id}
                        className={cn(
                          "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs cursor-pointer select-none transition-colors",
                          checked
                            ? "bg-blue-600 border-blue-600 text-white font-semibold"
                            : "bg-white border-slate-200 text-slate-700 hover:bg-slate-100"
                        )}
                      >
                        <input
                          type="checkbox"
                          className="sr-only"
                          checked={checked}
                          onChange={() => {
                            if (checked) {
                              onBulkSelectedClassesChange(
                                bulkSelectedClasses.filter(
                                  (k) => k !== cls.namaKelas
                                )
                              );
                            } else {
                              onBulkSelectedClassesChange([
                                ...bulkSelectedClasses,
                                cls.namaKelas,
                              ]);
                            }
                          }}
                        />
                        Kelas {cls.namaKelas}
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold block">
                Filter Status Rapor
              </Label>
              <Select
                value={bulkStatusRapor}
                onValueChange={(val) => {
                  if (val) onBulkStatusRaporChange(val);
                }}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue>
                    {(val) => {
                      if (val === "Diterbitkan") return "Hanya Diterbitkan";
                      if (val === "Disahkan") return "Hanya Disahkan";
                      if (val === "Draf") return "Hanya Draf";
                      return "Semua Status Rapor";
                    }}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Semua Status Rapor</SelectItem>
                  <SelectItem value="Draf">Hanya Draf</SelectItem>
                  <SelectItem value="Disahkan">Hanya Disahkan</SelectItem>
                  <SelectItem value="Diterbitkan">Hanya Diterbitkan</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold block">
                Filter Ketuntasan Nilai
              </Label>
              <Select
                value={bulkKetuntasan}
                onValueChange={(val) => {
                  if (val) onBulkKetuntasanChange(val);
                }}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue>
                    {(val) => {
                      if (val === "Semua Tuntas") return "Hanya Semua Tuntas";
                      if (val === "Perlu Perbaikan")
                        return "Hanya Perlu Perbaikan";
                      return "Semua Siswa";
                    }}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Semua Siswa</SelectItem>
                  <SelectItem value="Semua Tuntas">
                    Hanya Semua Tuntas
                  </SelectItem>
                  <SelectItem value="Perlu Perbaikan">
                    Hanya Perlu Perbaikan
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-semibold block">
              Urutan Lembar Cetak
            </Label>
            <Select
              value={bulkSortBy}
              onValueChange={(val) => {
                if (val) onBulkSortByChange(val);
              }}
            >
              <SelectTrigger className="h-9 text-xs">
                <SelectValue>
                  {(val) => {
                    if (val === "nis_asc") return "Nomor Induk Siswa (NIS)";
                    if (val === "rata_desc") return "Nilai Rata-rata Tertinggi";
                    return "Nama Siswa (A ke Z)";
                  }}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="nama_asc">Nama Siswa (A ke Z)</SelectItem>
                <SelectItem value="nis_asc">Nomor Induk Siswa (NIS)</SelectItem>
                <SelectItem value="rata_desc">
                  Nilai Rata-rata Tertinggi
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            disabled={loadingBulkPrint}
          >
            Batal
          </Button>
          <Button
            size="sm"
            onClick={onExecuteBulkPrint}
            disabled={loadingBulkPrint}
            className="gap-1.5 bg-blue-600 hover:bg-blue-700 text-white"
          >
            {loadingBulkPrint ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Printer className="w-3.5 h-3.5" />
            )}
            {loadingBulkPrint
              ? "Menyiapkan Dokumen..."
              : "Cetak Massal Sekarang"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface EraporPublishClassModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedKelas: string;
  totalClasses?: number;
  stats: {
    total: number;
    draf: number;
    disahkan: number;
    siapTerbit: number;
    disahkanTanpaNilai: number;
    diterbitkan: number;
  };
  publishingClass: boolean;
  onPublishClass: (status: "Diterbitkan" | "Disahkan" | "Draf") => void;
}

export function EraporPublishClassModal({
  open,
  onOpenChange,
  selectedKelas,
  totalClasses,
  stats,
  publishingClass,
  onPublishClass,
}: EraporPublishClassModalProps) {
  const isAllClasses = selectedKelas === "ALL";
  const allApprovedAlreadyPublished =
    stats.siapTerbit === 0 && stats.diterbitkan > 0 && stats.draf === 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Send className="w-4 h-4 text-emerald-600" />
            {isAllClasses
              ? `Penerbitan Rapor Seluruh Kelas${totalClasses ? ` (${totalClasses} Kelas)` : ""}`
              : `Penerbitan Rapor Kelas ${selectedKelas}`}
          </DialogTitle>
          <DialogDescription className="text-xs">
            {isAllClasses
              ? "Hanya rapor yang sudah berstatus Disahkan Wali Kelas dan memiliki nilai yang akan diterbitkan sekaligus agar dapat dibuka & diunduh (PDF) oleh siswa."
              : "Hanya rapor yang sudah berstatus Disahkan Wali Kelas dan memiliki nilai yang akan diterbitkan agar dapat dibuka & diunduh (PDF) oleh siswa."}
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-3 gap-2 py-2 text-center">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
            <p className="text-[11px] text-slate-500">Total Siswa</p>
            <p className="text-base font-bold font-mono text-slate-900">
              {stats.total}
            </p>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-2.5">
            <p className="text-[11px] text-emerald-700">Siap Terbit</p>
            <p className="text-base font-bold font-mono text-emerald-700">
              {stats.siapTerbit}
            </p>
            <p className="text-[10px] text-emerald-600/80">Sudah Disahkan</p>
          </div>
          <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-2.5">
            <p className="text-[11px] text-blue-700">Sudah Terbit</p>
            <p className="text-base font-bold font-mono text-blue-700">
              {stats.diterbitkan}
            </p>
          </div>
        </div>

        {(stats.draf > 0 || stats.disahkanTanpaNilai > 0) && (
          <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 space-y-1">
            {stats.draf > 0 && (
              <p>
                <strong>{stats.draf} siswa</strong> masih berstatus{" "}
                <strong>Draf</strong> dan dilewati otomatis (wajib disahkan Wali
                Kelas terlebih dahulu).
              </p>
            )}
            {stats.disahkanTanpaNilai > 0 && (
              <p>
                <strong>{stats.disahkanTanpaNilai} siswa</strong> sudah Disahkan
                namun belum memiliki nilai mapel sehingga dilewati otomatis.
              </p>
            )}
          </div>
        )}

        <DialogFooter className="flex flex-col-reverse sm:flex-row sm:justify-between gap-2 pt-2">
          <div>
            {stats.diterbitkan > 0 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onPublishClass("Disahkan")}
                disabled={publishingClass}
                className="text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                title="Mengembalikan rapor yang sudah diterbitkan ke status Disahkan"
              >
                {isAllClasses ? "Batalkan Terbit Semua" : "Batalkan Terbit"}
              </Button>
            )}
          </div>
          <div className="flex items-center gap-2 justify-end">
            <Button
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
              disabled={publishingClass}
            >
              Batal
            </Button>
            <Button
              size="sm"
              onClick={() => onPublishClass("Diterbitkan")}
              disabled={publishingClass || stats.siapTerbit === 0}
              className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              {publishingClass ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              {allApprovedAlreadyPublished
                ? "Semua Sudah Terbit"
                : stats.siapTerbit === 0
                  ? "Belum Ada Siap Terbit"
                  : isAllClasses
                    ? `Terbitkan Semua (${stats.siapTerbit})`
                    : `Terbitkan (${stats.siapTerbit})`}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface EraporNoteModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedKelas: string;
  selectedStudent: ClassReportSummaryItem | null;
  noteForm: EraporNoteFormState;
  onNoteFormChange: (next: EraporNoteFormState) => void;
  savingNote: boolean;
  onSaveNote: () => void;
}

export function EraporNoteModal({
  open,
  onOpenChange,
  selectedKelas,
  selectedStudent,
  noteForm,
  onNoteFormChange,
  savingNote,
  onSaveNote,
}: EraporNoteModalProps) {
  const ekskulItems: EraporEkskulItem[] =
    noteForm.ekskulList.length > 0
      ? noteForm.ekskulList
      : [{ nama: "", nilai: "", keterangan: "" }];

  const updateEkskulItem = (
    index: number,
    patch: Partial<EraporEkskulItem>
  ) => {
    const next = ekskulItems.map((item, idx) =>
      idx === index ? { ...item, ...patch } : item
    );
    onNoteFormChange({ ...noteForm, ekskulList: next });
  };

  const addEkskulItem = () => {
    if (ekskulItems.length >= 10) return;
    onNoteFormChange({
      ...noteForm,
      ekskulList: [...ekskulItems, { nama: "", nilai: "", keterangan: "" }],
    });
  };

  const removeEkskulItem = (index: number) => {
    if (ekskulItems.length <= 1) {
      onNoteFormChange({
        ...noteForm,
        ekskulList: [{ nama: "", nilai: "", keterangan: "" }],
      });
      return;
    }
    onNoteFormChange({
      ...noteForm,
      ekskulList: ekskulItems.filter((_, idx) => idx !== index),
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Catatan Wali Kelas dan Ekstrakurikuler</DialogTitle>
          <DialogDescription>
            {selectedStudent
              ? `${selectedStudent.namaLengkap} (${selectedStudent.nis}) - Kelas ${selectedKelas}`
              : "Pengisian catatan evaluasi siswa"}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2 text-xs">
          <div>
            <Label className="text-xs font-semibold mb-1 block">
              Catatan Perkembangan Karakter dan Kedisiplinan:
            </Label>
            <textarea
              rows={3}
              className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-xs shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              placeholder="Tuliskan catatan motivasi, kedisiplinan, dan perkembangan sikap siswa atau siswi..."
              value={noteForm.catatanWaliKelas}
              onChange={(e) =>
                onNoteFormChange({
                  ...noteForm,
                  catatanWaliKelas: e.target.value,
                })
              }
            />
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <Label className="text-xs font-semibold block">
                Kegiatan Ekstrakurikuler ({ekskulItems.length}):
              </Label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={addEkskulItem}
                disabled={ekskulItems.length >= 10}
                className="h-7 px-2.5 text-[11px] gap-1"
              >
                <Plus className="w-3 h-3" />
                Tambah Ekskul
              </Button>
            </div>

            <div className="space-y-2.5">
              {ekskulItems.map((item, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-600">
                      Ekskul #{idx + 1}
                    </span>
                    {ekskulItems.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeEkskulItem(idx)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-600 hover:text-rose-700 cursor-pointer"
                        title="Hapus ekstrakurikuler ini"
                      >
                        <Trash2 className="w-3 h-3" />
                        Hapus
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <Label className="text-[11px] font-medium text-slate-600 mb-1 block">
                        Nama Kegiatan:
                      </Label>
                      <Input
                        className="text-xs bg-white"
                        placeholder="Misal: Pramuka Dirgantara"
                        value={item.nama}
                        onChange={(e) =>
                          updateEkskulItem(idx, { nama: e.target.value })
                        }
                      />
                    </div>

                    <div>
                      <Label className="text-[11px] font-medium text-slate-600 mb-1 block">
                        Predikat Nilai:
                      </Label>
                      <Select
                        value={item.nilai || "none"}
                        onValueChange={(val) => {
                          updateEkskulItem(idx, {
                            nilai: !val || val === "none" ? "" : val,
                          });
                        }}
                      >
                        <SelectTrigger className="text-xs bg-white">
                          <SelectValue placeholder="Pilih Nilai">
                            {(val) => {
                              if (val === "Sangat Baik") return "Sangat Baik";
                              if (val === "Baik") return "Baik";
                              if (val === "Cukup") return "Cukup";
                              return "Belum diisi";
                            }}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Belum diisi</SelectItem>
                          <SelectItem value="Sangat Baik">
                            Sangat Baik
                          </SelectItem>
                          <SelectItem value="Baik">Baik</SelectItem>
                          <SelectItem value="Cukup">Cukup</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div>
                    <Label className="text-[11px] font-medium text-slate-600 mb-1 block">
                      Keterangan Capaian:
                    </Label>
                    <Input
                      className="text-xs bg-white"
                      placeholder="Misal: Aktif dalam kegiatan baris-berbaris dan upacara bendera."
                      value={item.keterangan}
                      onChange={(e) =>
                        updateEkskulItem(idx, { keterangan: e.target.value })
                      }
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div>
            <Label className="text-xs font-semibold mb-1 block">
              Status Pengesahan Rapor Siswa:
            </Label>
            {(() => {
              const isCurrentlyDraft =
                (selectedStudent?.statusRapor || "Draf") === "Draf";
              return (
                <>
                  <Select
                    value={noteForm.statusRapor}
                    onValueChange={(val) => {
                      if (val) {
                        onNoteFormChange({
                          ...noteForm,
                          statusRapor: val as
                            | "Draf"
                            | "Disahkan"
                            | "Diterbitkan",
                        });
                      }
                    }}
                  >
                    <SelectTrigger className="text-xs">
                      <SelectValue placeholder="Pilih Status">
                        {(val) => {
                          if (val === "Disahkan") return "Disahkan Wali Kelas";
                          if (val === "Diterbitkan")
                            return "Diterbitkan (Resmi)";
                          return "Draf (Masih Dapat Diubah)";
                        }}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Draf">
                        Draf (Masih Dapat Diubah)
                      </SelectItem>
                      <SelectItem value="Disahkan">
                        Disahkan Wali Kelas
                      </SelectItem>
                      <SelectItem
                        value="Diterbitkan"
                        disabled={isCurrentlyDraft}
                      >
                        {isCurrentlyDraft
                          ? "Diterbitkan (Sahkan terlebih dahulu)"
                          : "Diterbitkan (Resmi)"}
                      </SelectItem>
                    </SelectContent>
                  </Select>
                  {isCurrentlyDraft && (
                    <p className="text-[11px] text-slate-500 mt-1.5">
                      Alur status: <strong>Draf</strong> →{" "}
                      <strong>Disahkan Wali Kelas</strong> →{" "}
                      <strong>Diterbitkan</strong>. Simpan sebagai Disahkan dulu
                      sebelum diterbitkan ke siswa.
                    </p>
                  )}
                </>
              );
            })()}
          </div>
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
          >
            Batal
          </Button>
          <Button
            size="sm"
            onClick={onSaveNote}
            disabled={savingNote}
            className="gap-2"
          >
            {savingNote ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            Simpan Catatan
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
