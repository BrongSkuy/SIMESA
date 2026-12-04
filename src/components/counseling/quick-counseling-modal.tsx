"use client";

import React, { useState, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  HeartHandshake,
  FileText,
  UserCheck,
  Loader2,
  AlertCircle,
} from "lucide-react";
import { toast } from "sonner";
import {
  COUNSELING_CATEGORIES,
  COUNSELING_SERVICES,
  MONITORING_ASPECTS,
  DISPENSATION_REASONS,
  getKerahasiaanOptionLabel,
  addMinutesToTime,
  CounselingCategory,
  CounselingService,
  ConfidentialityLevel,
  MonitoringAspect,
  DispensationReason,
  CounselingSessionItem,
  StudentMonitoringLogItem,
  DispensationLetterItem,
} from "@/lib/counseling";

function getLocalIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export interface StudentOption {
  id: string;
  namaLengkap: string;
  nis: string;
  kelas: string;
}

interface QuickCounselingModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: "counseling" | "monitoring" | "dispensation";
  studentsList: StudentOption[];
  defaultStudentId?: string;
  editingSession?: CounselingSessionItem | null;
  editingMonitoring?: StudentMonitoringLogItem | null;
  onSuccess: () => void;
  onDispensationCreated?: (dispensation: DispensationLetterItem) => void;
}

export function QuickCounselingModal({
  open,
  onOpenChange,
  mode,
  studentsList,
  defaultStudentId,
  editingSession,
  editingMonitoring,
  onSuccess,
  onDispensationCreated,
}: QuickCounselingModalProps) {
  const isEditingSession = mode === "counseling" && Boolean(editingSession?.id);
  const isEditingMonitoring =
    mode === "monitoring" && Boolean(editingMonitoring?.id);
  const isEditing = isEditingSession || isEditingMonitoring;
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Form states
  const [selectedStudentId, setSelectedStudentId] = useState("");
  const [tanggal, setTanggal] = useState(getLocalIsoDate);
  const [waktuMulai, setWaktuMulai] = useState("09:00");
  const [waktuSelesai, setWaktuSelesai] = useState("09:45");
  const [kategori, setKategori] = useState<CounselingCategory>("Akademik dan Belajar");
  const [jenisLayanan, setJenisLayanan] = useState<CounselingService>("Konseling Perorangan");
  const [tingkatKerahasiaan, setTingkatKerahasiaan] = useState<ConfidentialityLevel>("Umum");
  const [pokokMasalah, setPokokMasalah] = useState("");
  const [pendekatanKonseling, setPendekatanKonseling] = useState("");
  const [hasilKonseling, setHasilKonseling] = useState("");
  const [tindakLanjut, setTindakLanjut] = useState("");
  const [createDispensation, setCreateDispensation] = useState(false);

  // Monitoring log states
  const [aspekPengamatan, setAspekPengamatan] = useState<MonitoringAspect>("Kedisiplinan dan Sikap");
  const [catatanPerkembangan, setCatatanPerkembangan] = useState("");
  const [rekomendasi, setRekomendasi] = useState("");

  // Dispensasi states
  const [keperluan, setKeperluan] = useState<DispensationReason>("Bimbingan Konseling");
  const [keteranganDispensasi, setKeteranganDispensasi] = useState("");

  // Reset or prefill form when opened or mode changed
  useEffect(() => {
    if (open) {
      setErrorMessage(null);
      if (mode === "counseling" && editingSession) {
        const start = editingSession.waktuMulai || "09:00";
        const validEnd = /^\d{1,2}:\d{2}$/.test(editingSession.waktuSelesai || "")
          ? editingSession.waktuSelesai
          : addMinutesToTime(start, 45);
        setSelectedStudentId(editingSession.studentId);
        setTanggal(editingSession.tanggal || getLocalIsoDate());
        setWaktuMulai(start);
        setWaktuSelesai(validEnd);
        setKategori(editingSession.kategori || "Akademik dan Belajar");
        setJenisLayanan(editingSession.jenisLayanan || "Konseling Perorangan");
        setTingkatKerahasiaan(editingSession.tingkatKerahasiaan || "Umum");
        setPokokMasalah(editingSession.pokokMasalah || "");
        setPendekatanKonseling(editingSession.pendekatanKonseling || "");
        setHasilKonseling(editingSession.hasilKonseling || "");
        setTindakLanjut(editingSession.tindakLanjut || "");
        setCreateDispensation(false);
      } else if (mode === "monitoring" && editingMonitoring) {
        setSelectedStudentId(editingMonitoring.studentId);
        setTanggal(editingMonitoring.tanggal || getLocalIsoDate());
        setAspekPengamatan(
          editingMonitoring.aspekPengamatan || "Kedisiplinan dan Sikap"
        );
        setCatatanPerkembangan(editingMonitoring.catatanPerkembangan || "");
        setRekomendasi(editingMonitoring.rekomendasi || "");
      } else {
        setTanggal(getLocalIsoDate());
        setSelectedStudentId(defaultStudentId || "");
        setWaktuMulai("09:00");
        setWaktuSelesai("09:45");
        if (mode === "counseling") {
          setKategori("Akademik dan Belajar");
          setJenisLayanan("Konseling Perorangan");
          setTingkatKerahasiaan("Umum");
          setPokokMasalah("");
          setPendekatanKonseling("");
          setHasilKonseling("");
          setTindakLanjut("");
          setCreateDispensation(false);
        } else if (mode === "monitoring") {
          setAspekPengamatan("Kedisiplinan dan Sikap");
          setCatatanPerkembangan("");
          setRekomendasi("");
        } else if (mode === "dispensation") {
          setKeperluan("Bimbingan Konseling");
          setKeteranganDispensasi("");
        }
      }
    }
  }, [open, mode, defaultStudentId, editingSession, editingMonitoring]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!selectedStudentId) {
      setErrorMessage("Silakan pilih siswa terlebih dahulu.");
      return;
    }

    setSubmitting(true);
    let createdDispensationForPreview: DispensationLetterItem | null = null;
    try {
      if (mode === "counseling") {
        if (!pokokMasalah.trim()) {
          setErrorMessage("Pokok masalah yang dibahas wajib diisi.");
          setSubmitting(false);
          return;
        }

        if (isEditingSession && editingSession) {
          const res = await fetch(
            `/api/counseling/sessions/${encodeURIComponent(editingSession.id)}`,
            {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                tanggal,
                waktuMulai,
                waktuSelesai,
                kategori,
                jenisLayanan,
                tingkatKerahasiaan,
                pokokMasalah,
                pendekatanKonseling,
                hasilKonseling,
                tindakLanjut,
              }),
            }
          );

          if (!res.ok) {
            const errData = await res.json().catch(() => ({}));
            throw new Error(
              errData.error || "Gagal memperbarui catatan sesi konseling"
            );
          }
          toast.success("Catatan sesi bimbingan konseling berhasil diperbarui");
        } else {
          const res = await fetch("/api/counseling/sessions", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              studentId: selectedStudentId,
              tanggal,
              waktuMulai,
              waktuSelesai,
              kategori,
              jenisLayanan,
              tingkatKerahasiaan,
              pokokMasalah,
              pendekatanKonseling,
              hasilKonseling,
              tindakLanjut,
              createDispensation,
            }),
          });

          if (!res.ok) {
            const errData = await res.json().catch(() => ({}));
            throw new Error(errData.error || "Gagal mencatat sesi konseling");
          }
          const createdPayload = await res.json().catch(() => null);
          if (createDispensation && createdPayload?.dispensation) {
            createdDispensationForPreview =
              createdPayload.dispensation as DispensationLetterItem;
          }
          toast.success(
            createDispensation
              ? "Sesi konseling dicatat dan surat dispensasi otomatis diterbitkan"
              : "Sesi bimbingan konseling berhasil disimpan"
          );
        }
      } else if (mode === "monitoring") {
        if (!catatanPerkembangan.trim()) {
          setErrorMessage("Catatan perkembangan perilaku siswa wajib diisi.");
          setSubmitting(false);
          return;
        }

        if (isEditingMonitoring && editingMonitoring) {
          const res = await fetch("/api/counseling/monitoring", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              id: editingMonitoring.id,
              tanggal,
              aspekPengamatan,
              catatanPerkembangan,
              rekomendasi,
            }),
          });

          if (!res.ok) {
            const errData = await res.json().catch(() => ({}));
            throw new Error(
              errData.error || "Gagal memperbarui catatan pemantauan"
            );
          }
          toast.success("Catatan pantauan karakter siswa berhasil diperbarui");
        } else {
          const res = await fetch("/api/counseling/monitoring", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              studentId: selectedStudentId,
              tanggal,
              aspekPengamatan,
              catatanPerkembangan,
              rekomendasi,
            }),
          });

          if (!res.ok) {
            const errData = await res.json().catch(() => ({}));
            throw new Error(
              errData.error || "Gagal menyimpan catatan pemantauan"
            );
          }
          toast.success("Catatan pantauan karakter siswa berhasil disimpan");
        }
      } else if (mode === "dispensation") {
        const res = await fetch("/api/counseling/dispensation", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            studentId: selectedStudentId,
            tanggal,
            jamMulai: waktuMulai,
            jamSelesai: waktuSelesai,
            keperluan,
            keterangan: keteranganDispensasi,
          }),
        });

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.error || "Gagal menerbitkan surat dispensasi");
        }
        const createdDisp = (await res.json().catch(() => null)) as
          | DispensationLetterItem
          | null;
        if (createdDisp?.id) {
          createdDispensationForPreview = createdDisp;
        }
        toast.success("Surat dispensasi kelas resmi berhasil diterbitkan");
      }

      onSuccess();
      onOpenChange(false);
      if (createdDispensationForPreview) {
        onDispensationCreated?.(createdDispensationForPreview);
      }
    } catch (err: unknown) {
      if (err instanceof Error) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage("Terjadi kesalahan sistem saat menyimpan data.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto p-5 sm:p-6 bg-white">
        <DialogHeader className="border-b pb-3">
          <DialogTitle className="flex items-center gap-2 text-lg font-bold text-foreground">
            {mode === "counseling" && (
              <>
                <HeartHandshake className="w-5 h-5 text-teal-600" />
                {isEditingSession
                  ? "Perbarui Catatan Sesi Bimbingan Konseling"
                  : "Catat Sesi Bimbingan Konseling Baru"}
              </>
            )}
            {mode === "monitoring" && (
              <>
                <UserCheck className="w-5 h-5 text-teal-600" />
                {isEditingMonitoring
                  ? "Perbarui Catatan Pemantauan Karakter Siswa"
                  : "Tambah Catatan Pemantauan Karakter Siswa"}
              </>
            )}
            {mode === "dispensation" && (
              <>
                <FileText className="w-5 h-5 text-emerald-600" />
                Terbitkan Surat Dispensasi Kelas
              </>
            )}
          </DialogTitle>
          <p className="text-xs text-muted-foreground mt-1">
            {mode === "counseling" &&
              "Data bimbingan tersimpan aman dan terkelola sesuai asas kerahasiaan BK sekolah."}
            {mode === "monitoring" &&
              "Catatan pemantauan berkala untuk mengamati perkembangan kepribadian siswa."}
            {mode === "dispensation" &&
              "Surat resmi izin meninggalkan ruang kelas agar absensi siswa tetap terverifikasi sah."}
          </p>
        </DialogHeader>

        {errorMessage && (
          <div className="bg-rose-50 border border-rose-200 text-rose-800 p-3 rounded-md text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 text-sm">
          {/* Kolom 1: Siswa */}
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">
              Pilih Siswa yang Bersangkutan <span className="text-rose-500">*</span>
            </Label>
            <Select
              value={selectedStudentId}
              disabled={isEditing}
              onValueChange={(val) => {
                if (val) setSelectedStudentId(val);
              }}
            >
              <SelectTrigger className="w-full text-xs">
                <SelectValue placeholder="Pilih nama siswa atau nomor induk siswa...">
                  {(val) => {
                    if (!val) return "Pilih nama siswa atau nomor induk siswa...";
                    const student = studentsList.find((s) => s.id === val);
                    if (student) {
                      return `${student.namaLengkap} | NIS ${student.nis} | Kelas ${student.kelas}`;
                    }
                    const fallback = editingSession || editingMonitoring;
                    if (fallback?.studentName) {
                      return `${fallback.studentName} | NIS ${fallback.studentNis || "-"} | Kelas ${fallback.studentKelas || "-"}`;
                    }
                    return "Pilih nama siswa atau nomor induk siswa...";
                  }}
                </SelectValue>
              </SelectTrigger>
              <SelectContent className="max-h-56">
                {studentsList.map((s) => (
                  <SelectItem key={s.id} value={s.id} className="text-xs">
                    {s.namaLengkap} | NIS {s.nis} | Kelas {s.kelas}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-[11px] text-muted-foreground">
              Pilih siswa dari daftar untuk menghubungkan riwayat pembinaan secara terpadu.
            </p>
          </div>

          {/* Kolom Waktu & Tanggal */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">
                Tanggal Pelaksanaan <span className="text-rose-500">*</span>
              </Label>
              <Input
                type="date"
                value={tanggal}
                onChange={(e) => setTanggal(e.target.value)}
                required
              />
            </div>
            {mode !== "monitoring" && (
              <>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">
                    Jam Mulai <span className="text-rose-500">*</span>
                  </Label>
                  <Input
                    type="time"
                    value={waktuMulai}
                    onChange={(e) => setWaktuMulai(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">
                    Jam Selesai <span className="text-rose-500">*</span>
                  </Label>
                  <Input
                    type="time"
                    value={waktuSelesai}
                    onChange={(e) => setWaktuSelesai(e.target.value)}
                    required
                  />
                </div>
              </>
            )}
          </div>

          {/* FORM KHUSUS SESI KONSELING */}
          {mode === "counseling" && (
            <>
              {/* Kategori Bimbingan */}
              <div className="space-y-2">
                <Label className="text-xs font-semibold">
                  Kategori Masalah Bimbingan <span className="text-rose-500">*</span>
                </Label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {COUNSELING_CATEGORIES.map((cat) => (
                    <label
                      key={cat}
                      className={`flex items-center gap-2 p-2.5 rounded-lg border cursor-pointer transition text-xs ${
                        kategori === cat
                          ? "border-teal-600 bg-teal-50/80 font-semibold text-teal-900"
                          : "border-border hover:bg-muted/50 text-foreground"
                      }`}
                    >
                      <input
                        type="radio"
                        name="counseling-category"
                        checked={kategori === cat}
                        onChange={() => {
                          setKategori(cat);
                          if (cat === "Pribadi dan Sosial") {
                            setTingkatKerahasiaan("Rahasia");
                          }
                        }}
                        className="accent-teal-600"
                      />
                      <span>{cat}</span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Jenis Layanan & Kerahasiaan */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">
                    Bentuk Layanan Bimbingan <span className="text-rose-500">*</span>
                  </Label>
                  <Select
                    value={jenisLayanan}
                    onValueChange={(val) => {
                      if (val) setJenisLayanan(val as CounselingService);
                    }}
                  >
                    <SelectTrigger className="w-full text-xs">
                      <SelectValue>
                        {(val) => val || "Pilih bentuk layanan..."}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {COUNSELING_SERVICES.map((srv) => (
                        <SelectItem key={srv} value={srv} className="text-xs">
                          {srv}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">
                    Sifat Kerahasiaan Catatan <span className="text-rose-500">*</span>
                  </Label>
                  <Select
                    value={tingkatKerahasiaan}
                    onValueChange={(val) => {
                      if (val) setTingkatKerahasiaan(val as ConfidentialityLevel);
                    }}
                  >
                    <SelectTrigger className="w-full text-xs">
                      <SelectValue>
                        {(val) => getKerahasiaanOptionLabel(val)}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Umum" className="text-xs">
                        Umum (Wali kelas dapat ikut membaca catatan)
                      </SelectItem>
                      <SelectItem value="Rahasia" className="text-xs">
                        Rahasia (Khusus Guru BK dan Kepala Sekolah)
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {(tingkatKerahasiaan === "Rahasia" ||
                kategori === "Pribadi dan Sosial") && (
                <div className="rounded-lg border border-indigo-200 bg-indigo-50/70 px-3 py-2 text-[11px] text-indigo-900">
                  Identitas nama dan NIS siswa akan otomatis disamarkan pada daftar konseling dan riwayat aktivitas untuk menjaga asas kerahasiaan BK.
                </div>
              )}

              {/* Pokok Masalah */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">
                  Pokok Masalah yang Dibahas <span className="text-rose-500">*</span>
                </Label>
                <textarea
                  className="w-full min-h-[70px] p-2.5 text-xs rounded-md border border-input bg-background focus:ring-2 focus:ring-teal-500/40 focus:outline-none"
                  placeholder="Contoh: Siswa merasa kesulitan konsentrasi belajar mandiri dan memiliki kecemasan menjelang ujian kejuruan..."
                  value={pokokMasalah}
                  onChange={(e) => setPokokMasalah(e.target.value)}
                  required
                />
              </div>

              {/* Pendekatan & Solusi */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">
                  Solusi dan Pendekatan Konseling
                </Label>
                <textarea
                  className="w-full min-h-[60px] p-2.5 text-xs rounded-md border border-input bg-background focus:ring-2 focus:ring-teal-500/40 focus:outline-none"
                  placeholder="Contoh: Memberikan bimbingan manajemen waktu dan teknik relaksasi belajar terarah..."
                  value={pendekatanKonseling}
                  onChange={(e) => setPendekatanKonseling(e.target.value)}
                />
              </div>

              {/* Hasil Konseling */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">
                  Hasil Konseling
                </Label>
                <textarea
                  className="w-full min-h-[60px] p-2.5 text-xs rounded-md border border-input bg-background focus:ring-2 focus:ring-teal-500/40 focus:outline-none"
                  placeholder="Contoh: Siswa memahami jadwal belajar teratur dan berkomitmen hadir tepat waktu mulai pekan ini..."
                  value={hasilKonseling}
                  onChange={(e) => setHasilKonseling(e.target.value)}
                />
              </div>

              {/* Rencana Tindak Lanjut */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">
                  Rencana Tindak Lanjut
                </Label>
                <textarea
                  className="w-full min-h-[50px] p-2.5 text-xs rounded-md border border-input bg-background focus:ring-2 focus:ring-teal-500/40 focus:outline-none"
                  placeholder="Contoh: Evaluasi sesi kedua dijadwalkan hari Selasa pekan depan jam istirahat pertama..."
                  value={tindakLanjut}
                  onChange={(e) => setTindakLanjut(e.target.value)}
                />
              </div>

              {/* Checkbox Dispensasi Otomatis (hanya saat buat sesi baru) */}
              {!isEditingSession && (
                <div className="p-3 bg-teal-50/50 border border-teal-200/70 rounded-lg">
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={createDispensation}
                      onChange={(e) => setCreateDispensation(e.target.checked)}
                      className="mt-0.5 rounded accent-teal-600"
                    />
                    <div className="text-xs">
                      <span className="font-semibold text-foreground">
                        Terbitkan Surat Dispensasi Kelas Otomatis
                      </span>
                      <p className="text-muted-foreground mt-0.5">
                        Centang opsi ini jika sesi konseling dilaksanakan pada jam kegiatan belajar mengajar (KBM) agar siswa tidak tercatat meninggalkan kelas tanpa izin.
                      </p>
                    </div>
                  </label>
                </div>
              )}
            </>
          )}

          {/* FORM KHUSUS LOG PEMANTAUAN SISWA */}
          {mode === "monitoring" && (
            <>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">
                  Aspek Pengamatan Karakter <span className="text-rose-500">*</span>
                </Label>
                <Select
                  value={aspekPengamatan}
                  onValueChange={(val) => {
                    if (val) setAspekPengamatan(val as MonitoringAspect);
                  }}
                >
                  <SelectTrigger className="w-full text-xs">
                    <SelectValue>
                      {(val) => val || "Pilih aspek pengamatan..."}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {MONITORING_ASPECTS.map((asp) => (
                      <SelectItem key={asp} value={asp} className="text-xs">
                        {asp}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">
                  Catatan Pengamatan Perkembangan <span className="text-rose-500">*</span>
                </Label>
                <textarea
                  className="w-full min-h-[80px] p-2.5 text-xs rounded-md border border-input bg-background focus:ring-2 focus:ring-teal-500/40 focus:outline-none"
                  placeholder="Tuliskan catatan konkret terkait kemajuan atau perubahan perilaku siswa saat di lingkungan sekolah..."
                  value={catatanPerkembangan}
                  onChange={(e) => setCatatanPerkembangan(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">
                  Rekomendasi Pembinaan atau Tindakan
                </Label>
                <textarea
                  className="w-full min-h-[60px] p-2.5 text-xs rounded-md border border-input bg-background focus:ring-2 focus:ring-teal-500/40 focus:outline-none"
                  placeholder="Contoh: Berikan apresiasi positif atas kedisiplinan dan tugaskan pendampingan teman sebaya..."
                  value={rekomendasi}
                  onChange={(e) => setRekomendasi(e.target.value)}
                />
              </div>
            </>
          )}

          {/* FORM KHUSUS DISPENSASI KELAS */}
          {mode === "dispensation" && (
            <>
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">
                  Keperluan Izin Meninggalkan Kelas <span className="text-rose-500">*</span>
                </Label>
                <Select
                  value={keperluan}
                  onValueChange={(val) => {
                    if (val) setKeperluan(val as DispensationReason);
                  }}
                >
                  <SelectTrigger className="w-full text-xs">
                    <SelectValue>
                      {(val) => val || "Pilih keperluan izin..."}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {DISPENSATION_REASONS.map((reason) => (
                      <SelectItem key={reason} value={reason} className="text-xs">
                        {reason}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">
                  Keterangan Tambahan Keperluan Izin
                </Label>
                <textarea
                  className="w-full min-h-[70px] p-2.5 text-xs rounded-md border border-input bg-background focus:ring-2 focus:ring-teal-500/40 focus:outline-none"
                  placeholder="Contoh: Beristirahat sementara di ruang UKS karena mengalami pusing saat praktikum kejuruan..."
                  value={keteranganDispensasi}
                  onChange={(e) => setKeteranganDispensasi(e.target.value)}
                />
              </div>
            </>
          )}

          <DialogFooter className="border-t pt-3 flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
              className="cursor-pointer"
            >
              Batalkan
            </Button>
            <Button
              type="submit"
              disabled={submitting}
              className="bg-teal-700 hover:bg-teal-800 text-white min-w-[120px] cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Menyimpan...
                </>
              ) : isEditing ? (
                "Perbarui Data"
              ) : mode === "dispensation" ? (
                "Terbitkan & Pratinjau Cetak"
              ) : (
                "Simpan Data"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
