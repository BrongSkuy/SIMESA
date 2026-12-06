/**
 * Client-safe constants, types, and pure helpers for Modul Ekstrakurikuler.
 */
import type { EraporEkskulItem, PredicateThresholds } from "@/lib/erapor-utils";
import { DEFAULT_PREDICATE_THRESHOLDS } from "@/lib/erapor-utils";

export const EXTRACURRICULAR_CATEGORIES = [
  "Wajib",
  "Sains dan Dirgantara",
  "Olahraga",
  "Seni dan Budaya",
  "Kepemimpinan dan Sosial",
] as const;

export type ExtracurricularCategory = (typeof EXTRACURRICULAR_CATEGORIES)[number];

export const ENROLLMENT_STATUSES = [
  "Menunggu",
  "Disetujui",
  "Ditolak",
  "Keluar",
] as const;

export type EnrollmentStatus = (typeof ENROLLMENT_STATUSES)[number];

export const EKSKUL_PREDICATES = [
  "Sangat Baik",
  "Baik",
  "Cukup",
  "Kurang",
] as const;

export type EkskulPredicate = (typeof EKSKUL_PREDICATES)[number];

/** Batas wajar ekskul aktif atau menunggu per siswa dalam 1 semester (mendukung > 1 ekskul) */
export const MAX_ACTIVE_EKSKUL_PER_STUDENT = 3;

export interface ExtracurricularItem {
  id: string;
  nama: string;
  kategori: string;
  deskripsi?: string | null;
  jadwal?: string | null;
  lokasi?: string | null;
  pembinaUserId?: string | null;
  pembinaNama?: string | null;
  kuota?: number | null;
  isOpenRegistration: boolean;
  isActive: boolean;
  createdAt?: number | null;
  updatedAt?: number | null;
  // Ringkasan semester aktif
  jumlahAnggota: number;
  jumlahMenunggu: number;
  jumlahDinilai: number;
  canManageThis?: boolean;
}

export interface ExtracurricularEnrollmentItem {
  id: string;
  extracurricularId: string;
  extracurricularNama: string;
  extracurricularKategori?: string;
  extracurricularJadwal?: string | null;
  extracurricularLokasi?: string | null;
  pembinaNama?: string | null;
  studentId: string;
  studentName: string;
  studentNis: string;
  studentKelas: string;
  periode: string;
  status: EnrollmentStatus;
  nilaiPredikat?: string | null;
  nilaiAngka?: number | null;
  keterangan?: string | null;
  disetujuiOleh?: string | null;
  disetujuiAt?: number | null;
  dinilaiOleh?: string | null;
  dinilaiAt?: number | null;
  createdAt?: number | null;
  updatedAt?: number | null;
}

export interface StudentEkskulCatalogItem {
  id: string;
  nama: string;
  kategori: string;
  deskripsi?: string | null;
  jadwal?: string | null;
  lokasi?: string | null;
  pembinaUserId?: string | null;
  pembinaNama?: string | null;
  kuota?: number | null;
  isOpenRegistration: boolean;
  isActive: boolean;
  jumlahAnggota: number;
  isFull: boolean;
  myStatus: EnrollmentStatus | null;
  myEnrollmentId: string | null;
}

/**
 * Mengonversi nilai angka (0..100) opsional ke predikat ekskul
 * menggunakan skala batas predikat sekolah.
 */
export function scoreToEkskulPredicate(
  score: number,
  thresholds: PredicateThresholds = DEFAULT_PREDICATE_THRESHOLDS
): EkskulPredicate {
  if (!Number.isFinite(score)) return "Cukup";
  const rounded = Number(score.toFixed(2));
  if (rounded >= thresholds.minA) return "Sangat Baik";
  if (rounded >= thresholds.minB) return "Baik";
  if (rounded >= thresholds.minC) return "Cukup";
  return "Kurang";
}

/**
 * Menghasilkan saran deskripsi capaian ekstrakurikuler siap cetak E-Rapor
 * berdasarkan predikat dan nama kegiatan.
 */
export function getDefaultEkskulDescription(
  predikat: string,
  ekskulName: string
): string {
  const name = ekskulName.trim() || "kegiatan ekstrakurikuler";
  switch (predikat) {
    case "Sangat Baik":
      return `Sangat aktif, disiplin, dan menunjukkan prestasi serta kepemimpinan menonjol dalam kegiatan ${name}.`;
    case "Baik":
      return `Aktif berpartisipasi, disiplin mengikuti latihan rutin, dan bekerja sama dengan baik dalam kegiatan ${name}.`;
    case "Cukup":
      return `Cukup aktif mengikuti kegiatan ${name} dan perlu meningkatkan konsistensi kehadiran latihan.`;
    case "Kurang":
      return `Perlu bimbingan dan peningkatan keaktifan serta kehadiran dalam kegiatan ${name}.`;
    default:
      return `Mengikuti kegiatan ${name} pada semester berjalan.`;
  }
}

/**
 * Menentukan apakah seorang Pembina Ekskul berwenang mengelola ekskul tertentu,
 * baik melalui penugasan `pembinaUserId` maupun kecocokan nama ekskul di metadata role.
 */
export function canAdvisorManageExtracurricular(
  ekskul: { nama: string; pembinaUserId?: string | null },
  userId: string,
  assignedEkskulNames: readonly string[] = []
): boolean {
  if (ekskul.pembinaUserId && ekskul.pembinaUserId === userId) {
    return true;
  }
  const targetName = ekskul.nama.trim().toLowerCase();
  if (!targetName) return false;
  return assignedEkskulNames.some(
    (name) => name.trim().toLowerCase() === targetName
  );
}

/**
 * Menggabungkan daftar nilai ekskul otomatis dari Modul Ekstrakurikuler
 * dengan catatan legacy `student_report_notes` (tanpa duplikat nama ekskul).
 * Nilai dari Modul Ekstrakurikuler selalu diprioritaskan.
 */
export function mergeModuleAndLegacyEkskul(
  moduleItems: readonly EraporEkskulItem[],
  legacyItems: readonly EraporEkskulItem[]
): EraporEkskulItem[] {
  const result: EraporEkskulItem[] = [];
  const seen = new Set<string>();

  for (const item of moduleItems) {
    const nama = item.nama.trim();
    if (!nama) continue;
    const key = nama.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({
      nama,
      nilai: item.nilai.trim(),
      keterangan: item.keterangan.trim(),
    });
  }

  for (const item of legacyItems) {
    const nama = item.nama.trim();
    const nilai = item.nilai.trim();
    const keterangan = item.keterangan.trim();
    if (!nama && !nilai && !keterangan) continue;
    const key = nama.toLowerCase();
    if (key && seen.has(key)) continue;
    if (key) seen.add(key);
    result.push({ nama, nilai, keterangan });
  }

  return result;
}
