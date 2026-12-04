/**
 * Client-safe constants, types, and utility functions for BK Counseling & Kesiswaan (Fitur 12).
 *
 * PENTING: Sesuai standar UI/UX SIMESA, seluruh teks tampilan, label,
 * dan konstanta di modul ini TIDAK MENGGUNAKAN SIMBOL GARIS MIRING ('/').
 * Sebagai gantinya, digunakan kata hubung alami seperti 'dan', 'atau', '-', atau '|'.
 */

export const COUNSELING_CATEGORIES = [
  "Akademik dan Belajar",
  "Pribadi dan Sosial",
  "Karir dan Masa Depan",
  "Kedisiplinan dan Sikap",
] as const;

export type CounselingCategory = (typeof COUNSELING_CATEGORIES)[number];

export const COUNSELING_SERVICES = [
  "Konseling Perorangan",
  "Konseling Kelompok",
  "Mediasi Antar Teman",
  "Konsultasi Temu Orang Tua",
] as const;

export type CounselingService = (typeof COUNSELING_SERVICES)[number];

export const CONFIDENTIALITY_LEVELS = [
  "Umum",
  "Rahasia",
] as const;

export type ConfidentialityLevel = (typeof CONFIDENTIALITY_LEVELS)[number];

export const CASE_STATUSES = [
  "Dalam Pemantauan",
  "Selesai",
  "Rujukan Kasus",
] as const;

export type CaseStatus = (typeof CASE_STATUSES)[number];

export const MONITORING_ASPECTS = [
  "Kedisiplinan dan Sikap",
  "Motivasi Belajar",
  "Interaksi Sosial",
  "Keluarga dan Lingkungan",
] as const;

export type MonitoringAspect = (typeof MONITORING_ASPECTS)[number];

export const DISPENSATION_REASONS = [
  "Bimbingan Konseling",
  "Pemeriksaan Kesehatan di UKS",
  "Tugas Sekolah atau Perlombaan",
  "Urusan Keluarga Mendesak",
] as const;

export type DispensationReason = (typeof DISPENSATION_REASONS)[number];

export const DISPENSATION_STATUSES = [
  "Aktif",
  "Selesai",
  "Dibatalkan",
] as const;

export type DispensationStatus = (typeof DISPENSATION_STATUSES)[number];

export const HOME_VISIT_STATUSES = [
  "Dijadwalkan",
  "Terlaksana",
] as const;

export type HomeVisitStatus = (typeof HOME_VISIT_STATUSES)[number];

export interface HomeVisitLetterItem {
  id: string;
  studentId: string;
  tanggal: string;
  namaOrangTua?: string | null;
  pekerjaanOrangTua?: string | null;
  alamatRumah?: string | null;
  teleponOrangTua?: string | null;
  tujuanKunjungan?: string | null;
  hasilWawancara?: string | null;
  kesimpulan?: string | null;
  waliKelasNama?: string | null;
  statusKunjungan: HomeVisitStatus;
  dibuatOleh: string;
  dibuatOlehRole?: string | null;
  createdAt?: number | null;
  // Relational student info
  studentName?: string;
  studentNis?: string;
  studentKelas?: string;
}

export interface CounselingSessionItem {
  id: string;
  studentId: string;
  counselorId: string;
  tanggal: string;
  waktuMulai: string;
  waktuSelesai: string;
  kategori: CounselingCategory;
  jenisLayanan: CounselingService;
  tingkatKerahasiaan: ConfidentialityLevel;
  pokokMasalah: string;
  pendekatanKonseling?: string | null;
  hasilKonseling?: string | null;
  tindakLanjut?: string | null;
  statusKasus: CaseStatus;
  createdAt?: number | null;
  // Relational data
  studentName?: string;
  studentNis?: string;
  studentKelas?: string;
  counselorName?: string;
}

export interface StudentMonitoringLogItem {
  id: string;
  studentId: string;
  recordedBy: string;
  tanggal: string;
  aspekPengamatan: MonitoringAspect;
  catatanPerkembangan: string;
  rekomendasi?: string | null;
  createdAt?: number | null;
  // Relational data
  studentName?: string;
  studentNis?: string;
  studentKelas?: string;
  recorderName?: string;
}

export interface DispensationLetterItem {
  id: string;
  studentId: string;
  nomorSurat: string;
  tanggal: string;
  jamMulai: string;
  jamSelesai: string;
  keperluan: DispensationReason;
  keterangan?: string | null;
  diterbitkanOleh: string;
  penerbitRole?: string | null;
  statusDispensasi: DispensationStatus;
  createdAt?: number | null;
  // Relational data
  studentName?: string;
  studentNis?: string;
  studentKelas?: string;
  issuerName?: string;
  issuerRole?: string | null;
}

export interface CounselingOverviewSummary {
  totalSesiBulanIni: number;
  totalDalamPemantauan: number;
  totalSelesai: number;
  totalDispensasiHariIni: number;
}

/**
 * Mengembalikan tanggal lokal saat ini dalam format YYYY-MM-DD (menghindari pergeseran UTC 00:00-06:59 WIB).
 */
export function getLocalIsoDate(dateObj: Date = new Date()): string {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const d = String(dateObj.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Format tanggal Indonesia yang ramah pengguna dan bebas garis miring.
 * Contoh: 17 November 2026
 */
export function formatTanggalIndonesia(dateString: string): string {
  if (!dateString) return "-";
  try {
    const [year, month, day] = dateString.split("-").map(Number);
    if (!year || !month || !day) return dateString;
    const months = [
      "Januari",
      "Februari",
      "Maret",
      "April",
      "Mei",
      "Juni",
      "Juli",
      "Agustus",
      "September",
      "Oktober",
      "November",
      "Desember",
    ];
    return `${day} ${months[month - 1]} ${year}`;
  } catch {
    return dateString;
  }
}

/**
 * Konversi angka bulan ke format romawi standar dokumen dinas.
 */
function getRomanMonth(monthIndex: number): string {
  const romanMonths = [
    "I",
    "II",
    "III",
    "IV",
    "V",
    "VI",
    "VII",
    "VIII",
    "IX",
    "X",
    "XI",
    "XII",
  ];
  return romanMonths[monthIndex] || "I";
}

/**
 * Membuat nomor surat dispensasi resmi format dinas tanpa garis miring.
 * Format: 001-DSP-SMK-DIRGANTARA-XI-2026
 */
export function generateDispensationDocNumber(sequenceNumber: number, dateObj: Date = new Date()): string {
  const paddedSeq = String(sequenceNumber).padStart(3, "0");
  const romanMonth = getRomanMonth(dateObj.getMonth());
  const year = dateObj.getFullYear();
  return `${paddedSeq}-DSP-SMK-DIRGANTARA-${romanMonth}-${year}`;
}

/**
 * Menentukan apakah sesi konseling bersifat pribadi atau rahasia sehingga
 * identitas nama dan NIS siswa perlu disamarkan secara default di daftar dan log.
 */
export function isPrivateCounselingSession(session: {
  tingkatKerahasiaan?: string | null;
  kategori?: string | null;
}): boolean {
  return (
    session.tingkatKerahasiaan === "Rahasia" ||
    session.kategori === "Pribadi dan Sosial"
  );
}

/**
 * Menyamarkan nama lengkap siswa untuk menjaga asas kerahasiaan sesi pribadi BK.
 * Contoh: "Rizki Ramadhan" -> "R**** R*******"
 */
export function maskStudentName(name: string | null | undefined): string {
  const cleaned = String(name || "").trim();
  if (!cleaned) return "Siswa Dirahasiakan";
  return cleaned
    .split(/\s+/)
    .map((word) => {
      if (word.length <= 1) return "*";
      return `${word[0]}${"*".repeat(word.length - 1)}`;
    })
    .join(" ");
}

/**
 * Menyamarkan nomor induk siswa (NIS) untuk sesi pribadi atau rahasia.
 * Contoh: "2024003" -> "****003"
 */
export function maskStudentNis(nis: string | null | undefined): string {
  const cleaned = String(nis || "").trim();
  if (!cleaned) return "****";
  if (cleaned.length <= 3) return "*".repeat(cleaned.length);
  return `${"*".repeat(cleaned.length - 3)}${cleaned.slice(-3)}`;
}

/**
 * Helper untuk menghitung jam selesai default dari jam mulai (format HH:mm).
 * Contoh: addMinutesToTime("10:00", 45) -> "10:45"
 */
export function addMinutesToTime(timeStr: string, minutesToAdd: number = 45): string {
  const match = /^(\d{1,2}):(\d{2})$/.exec(String(timeStr || "").trim());
  if (!match) return timeStr || "10:45";
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (Number.isNaN(hours) || Number.isNaN(minutes)) return timeStr;
  const total = Math.min(23 * 60 + 59, Math.max(0, hours * 60 + minutes + minutesToAdd));
  const nextH = Math.floor(total / 60);
  const nextM = total % 60;
  return `${String(nextH).padStart(2, "0")}:${String(nextM).padStart(2, "0")}`;
}

/**
 * Helper untuk format waktu ramah pengguna tanpa garis miring.
 * Contoh: Pukul 09:00 sampai 10:30 WIB
 */
export function formatRentangWaktu(jamMulai: string, jamSelesai: string): string {
  const start = String(jamMulai || "").trim();
  const end = String(jamSelesai || "").trim();
  if (!start && !end) return "-";
  if (!end || end === start) return `Pukul ${start} WIB`;
  if (!/^\d{1,2}:\d{2}$/.test(end)) {
    return `Pukul ${start} WIB sampai ${end.toLowerCase()}`;
  }
  return `Pukul ${start} sampai ${end} WIB`;
}

/**
 * Badge style status kasus konseling
 */
export function getStatusKasusBadge(status: CaseStatus) {
  switch (status) {
    case "Dalam Pemantauan":
      return {
        label: "Dalam Pemantauan",
        badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
      };
    case "Selesai":
      return {
        label: "Selesai",
        badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
      };
    case "Rujukan Kasus":
      return {
        label: "Rujukan Kasus",
        badgeClass: "bg-purple-50 text-purple-800 border-purple-200",
      };
    default:
      return {
        label: status,
        badgeClass: "bg-muted text-muted-foreground border-border",
      };
  }
}

/**
 * Badge style tingkat kerahasiaan
 */
export function getKerahasiaanBadge(tingkat: ConfidentialityLevel) {
  if (tingkat === "Rahasia") {
    return {
      label: "Rahasia",
      badgeClass: "bg-rose-50 text-rose-800 border-rose-200",
    };
  }
  return {
    label: "Umum",
    badgeClass: "bg-blue-50 text-blue-800 border-blue-200",
  };
}

/**
 * Badge style status dispensasi
 */
export function getDispensasiStatusBadge(status: DispensationStatus) {
  switch (status) {
    case "Aktif":
      return {
        label: "Aktif",
        badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
      };
    case "Selesai":
      return {
        label: "Selesai",
        badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
      };
    case "Dibatalkan":
      return {
        label: "Dibatalkan",
        badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
      };
    default:
      return {
        label: status,
        badgeClass: "bg-muted text-muted-foreground border-border",
      };
  }
}

export function getHomeVisitStatusBadge(status: HomeVisitStatus) {
  if (status === "Terlaksana") {
    return {
      label: "Terlaksana",
      badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
    };
  }
  return {
    label: "Dijadwalkan",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
  };
}

/**
 * Resolusi label dropdown filter Base UI agar tidak menampilkan kode mentah "all".
 */
export function resolveFilterSelectLabel(
  value: string | null | undefined,
  allLabel: string
): string {
  if (!value || value === "all") return allLabel;
  return value;
}

/**
 * Label lengkap sifat kerahasiaan catatan untuk SelectValue Base UI.
 */
export function getKerahasiaanOptionLabel(
  value: string | null | undefined
): string {
  if (value === "Rahasia") {
    return "Rahasia (Khusus Guru BK dan Kepala Sekolah)";
  }
  return "Umum (Wali kelas dapat ikut membaca catatan)";
}
