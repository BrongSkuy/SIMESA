import type { StyledSheetConfig, ExcelCellValue } from "@/lib/excel-styled";
import { scoreCellStyle } from "@/lib/excel-styled";

/**
 * Konstanta, tipe data, dan fungsi utilitas murni (client-safe) untuk
 * Modul Learning Management System / Pembelajaran Daring (Fitur 10).
 *
 * Mematuhi standar UI dan UX SIMESA:
 * - Bebas simbol garis miring ('/'), bullet mentah, dan em-dash pada label tampilan.
 * - Menggunakan istilah resmi 'siswa' dan 'siswi'.
 */

export const LMS_MATERIAL_TYPES = [
  "Dokumen",
  "Video",
  "Tautan",
  "Teks",
] as const;
export type LmsMaterialType = (typeof LMS_MATERIAL_TYPES)[number];

export const LMS_ASSIGNMENT_STATUSES = ["Aktif", "Ditutup", "Draf"] as const;
export type LmsAssignmentStatus = (typeof LMS_ASSIGNMENT_STATUSES)[number];

export const LMS_SUBMISSION_STATUSES = [
  "Dikumpulkan",
  "Terlambat",
  "Dinilai",
] as const;
export type LmsSubmissionStatus = (typeof LMS_SUBMISSION_STATUSES)[number];

export const LMS_STORAGE_PROVIDERS = [
  "BLOB_PRIVATE",
  "LOCAL",
  "EXTERNAL",
] as const;
export type LmsStorageProvider = (typeof LMS_STORAGE_PROVIDERS)[number];

export const LMS_ALLOWED_EXTENSIONS = [
  ".pdf",
  ".doc",
  ".docx",
  ".ppt",
  ".pptx",
  ".xls",
  ".xlsx",
  ".jpg",
  ".jpeg",
  ".png",
] as const;

export const LMS_ACCEPT_ATTRIBUTE = LMS_ALLOWED_EXTENSIONS.join(",");
export const LMS_MAX_FILE_BYTES = 4 * 1024 * 1024; // 4 MB

export interface LmsTeachingScopeItem {
  kelas: string;
  mapel: string;
  teacherId: string | null;
  teacherName: string | null;
}

export interface LmsMaterialDto {
  id: string;
  judul: string;
  deskripsi: string | null;
  mapel: string;
  kelas: string;
  periode: string;
  teacherId: string | null;
  teacherName: string;
  createdByUserId: string;
  tipeMateri: LmsMaterialType;
  kontenTeks: string | null;
  fileUrl: string | null;
  fileName: string | null;
  fileSize: number | null;
  storageProvider: LmsStorageProvider | null;
  videoUrl: string | null;
  isPublished: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface LmsSubmissionSummaryDto {
  id: string;
  assignmentId: string;
  studentId: string;
  catatanSiswa: string | null;
  fileUrl: string | null;
  fileName: string | null;
  fileSize: number | null;
  storageProvider: LmsStorageProvider | null;
  tautanJawaban: string | null;
  submittedAt: string;
  isLate: boolean;
  nilai: number | null;
  umpanBalik: string | null;
  status: LmsSubmissionStatus;
  gradedBy: string | null;
  gradedAt: string | null;
  updatedAt: string;
}

export interface LmsAssignmentDto {
  id: string;
  judul: string;
  instruksi: string;
  mapel: string;
  kelas: string;
  periode: string;
  teacherId: string | null;
  teacherName: string;
  createdByUserId: string;
  batasWaktu: string;
  izinkanTerlambat: boolean;
  skorMaksimal: number;
  lampiranUrl: string | null;
  lampiranNama: string | null;
  lampiranSize: number | null;
  lampiranStorageProvider: LmsStorageProvider | null;
  status: LmsAssignmentStatus;
  createdAt: string;
  updatedAt: string;
  // Agregasi untuk tampilan Guru/Admin
  totalSiswaKelas?: number;
  submittedCount?: number;
  gradedCount?: number;
  lateCount?: number;
  // Pengumpulan pribadi untuk tampilan Siswa
  mySubmission?: LmsSubmissionSummaryDto | null;
}

export interface LmsStudentSubmissionRow {
  studentId: string;
  nis: string;
  namaLengkap: string;
  kelasSaatIni: string;
  isTransferredClass: boolean;
  statusSiswa: "aktif" | "nonaktif";
  submission: LmsSubmissionSummaryDto | null;
}

export interface LmsKpiStats {
  totalMateri: number;
  materiTerpublikasi: number;
  totalTugas: number;
  tugasAktif: number;
  menungguDinilai: number;
  totalPengumpulan: number;
  tingkatPengumpulanPersen: number;
  // Khusus siswa
  tugasBelumDikumpulkan?: number;
  rataRataNilai?: number | null;
}

export interface LmsContextResponse {
  roleMode: "admin" | "executive" | "guru" | "siswa";
  readOnly: boolean;
  activePeriode: string;
  availablePeriodes: string[];
  hasTeachingAssignment: boolean;
  teachingScope: LmsTeachingScopeItem[];
  classes: string[];
  subjects: string[];
  subjectTeachers?: Record<string, string>;
  studentProfile?: {
    id: string;
    nis: string;
    namaLengkap: string;
    kelas: string;
    status: "aktif" | "nonaktif";
  } | null;
  stats: LmsKpiStats;
}

export interface LmsTeacherSubjectCard {
  mapel: string;
  classes: string[];
  totalMateri: number;
  totalTugas: number;
  tugasAktif: number;
  menungguDinilai: number;
  totalPengumpulan: number;
  expectedSubmissions: number;
  tingkatPengumpulanPersen: number;
  lastUpdatedAt: string | null;
}

export interface LmsStudentSubjectCard {
  mapel: string;
  teacherName: string | null;
  totalMateri: number;
  totalTugas: number;
  tugasAktif: number;
  tugasBelumDikumpulkan: number;
  tugasTerkumpul: number;
  rataRataNilai: number | null;
  lastUpdatedAt: string | null;
}

/**
 * Menormalkan userId menjadi segmen direktori yang aman untuk prefix kepemilikan berkas LMS.
 */
export function sanitizeUserStorageSegment(userId: string): string {
  const cleaned = String(userId || "")
    .replace(/[^a-zA-Z0-9_-]+/g, "")
    .slice(0, 64);
  return cleaned || "user";
}

/**
 * Memvalidasi dan mengekstrak URL embed YouTube yang aman (`youtube-nocookie.com`).
 * Mengembalikan null apabila bukan tautan YouTube yang sah.
 */
export function parseYouTubeEmbedUrl(rawUrl: string): {
  videoId: string;
  embedUrl: string;
  watchUrl: string;
} | null {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) return null;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  const allowedHosts = new Set([
    "youtube.com",
    "www.youtube.com",
    "m.youtube.com",
    "youtu.be",
    "www.youtu.be",
    "youtube-nocookie.com",
    "www.youtube-nocookie.com",
  ]);
  if (!allowedHosts.has(host)) return null;

  let videoId: string | null = null;
  const pathParts = parsed.pathname.split("/").filter(Boolean);

  if (host === "youtu.be" || host === "www.youtu.be") {
    videoId = pathParts[0] || null;
  } else if (parsed.pathname === "/watch") {
    videoId = parsed.searchParams.get("v");
  } else if (
    pathParts.length >= 2 &&
    (pathParts[0] === "embed" ||
      pathParts[0] === "shorts" ||
      pathParts[0] === "live")
  ) {
    videoId = pathParts[1];
  }

  if (!videoId || !/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
    return null;
  }

  return {
    videoId,
    embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}`,
    watchUrl: `https://www.youtube.com/watch?v=${videoId}`,
  };
}

/**
 * Memvalidasi URL eksternal yang aman (hanya protokol http dan https).
 */
export function validateSafeExternalUrl(rawUrl: string): string | null {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed || trimmed.length > 1000) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
    if (!parsed.hostname || parsed.hostname.includes(" ")) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Mengonversi tanggal (YYYY-MM-DD) dan jam (HH:mm) WIB menjadi ISO-8601 WIB eksplisit (+07:00).
 * Mengembalikan null bila tanggal atau jam tidak valid secara kalender.
 */
export function parseWibInputToIso(
  dateStr: string,
  timeStr: string
): string | null {
  const cleanDate = String(dateStr || "").trim();
  const cleanTime = String(timeStr || "").trim();

  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(cleanDate);
  const timeMatch = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(cleanTime);
  if (!dateMatch || !timeMatch) return null;

  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  // Pastikan tanggal kalender riil (menolak 2026-02-30 dll.)
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }

  return `${cleanDate}T${cleanTime}:00+07:00`;
}

/**
 * Menormalkan string tenggat waktu ke format ISO-8601 WIB (+07:00).
 * Mendukung input ISO lengkap (+07:00 atau Z) maupun format "YYYY-MM-DDTHH:mm" (dianggap WIB).
 */
export function normalizeWibDeadline(rawDeadline: string): string | null {
  const trimmed = String(rawDeadline || "").trim();
  if (!trimmed) return null;

  // Format lokal tanpa offset: YYYY-MM-DDTHH:mm atau YYYY-MM-DDTHH:mm:ss
  const localMatch = /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/.exec(
    trimmed
  );
  if (localMatch) {
    const base = parseWibInputToIso(localMatch[1], `${localMatch[2]}:${localMatch[3]}`);
    if (!base) return null;
    const sec = localMatch[4] || "00";
    return `${localMatch[1]}T${localMatch[2]}:${localMatch[3]}:${sec}+07:00`;
  }

  // Format dengan offset eksplisit (+07:00 atau Z)
  const ms = Date.parse(trimmed);
  if (!Number.isFinite(ms)) return null;
  const { date, time } = isoToWibDateAndTime(new Date(ms).toISOString());
  return parseWibInputToIso(date, time);
}

/**
 * Mengonversi timestamp ISO menjadi pasangan tanggal dan jam WIB (untuk mengisi input form edit).
 */
export function isoToWibDateAndTime(iso: string): {
  date: string;
  time: string;
} {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) {
    return { date: "", time: "23:59" };
  }
  const dt = new Date(ms);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(dt);

  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value || "";

  const hour = get("hour") === "24" ? "00" : get("hour");
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    time: `${hour}:${get("minute")}`,
  };
}

const BULAN_INDONESIA = [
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

/**
 * Format waktu Indonesia bebas garis miring dalam zona WIB.
 * Contoh: "20 Desember 2026, 23:59 WIB"
 */
export function formatWibDateTime(iso?: string | null): string {
  if (!iso) return "-";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  const dt = new Date(ms);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(dt);

  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value || "";

  const day = Number(get("day"));
  const monthIdx = Number(get("month")) - 1;
  const year = get("year");
  const hour = get("hour") === "24" ? "00" : get("hour");
  const minute = get("minute");
  const monthName = BULAN_INDONESIA[monthIdx] || get("month");

  return `${day} ${monthName} ${year}, ${hour}:${minute} WIB`;
}

export interface DeadlineEvaluation {
  isPastDeadline: boolean;
  canSubmit: boolean;
  isLate: boolean;
  remainingLabel: string;
}

/**
 * Evaluasi status tenggat pengumpulan tugas berbasis waktu server UTC epoch
 * terhadap batasWaktu yang membawa offset WIB (+07:00).
 */
export function evaluateSubmissionDeadline(params: {
  batasWaktu: string;
  izinkanTerlambat: boolean;
  status?: LmsAssignmentStatus;
  nowMs?: number;
}): DeadlineEvaluation {
  const nowMs = params.nowMs ?? Date.now();
  const deadlineMs = Date.parse(params.batasWaktu);

  if (!Number.isFinite(deadlineMs)) {
    return {
      isPastDeadline: true,
      canSubmit: false,
      isLate: true,
      remainingLabel: "Tenggat tidak valid",
    };
  }

  if (params.status && params.status !== "Aktif") {
    return {
      isPastDeadline: nowMs > deadlineMs,
      canSubmit: false,
      isLate: nowMs > deadlineMs,
      remainingLabel:
        params.status === "Ditutup" ? "Pengumpulan ditutup" : "Masih draf",
    };
  }

  const diffMs = deadlineMs - nowMs;
  const isPastDeadline = diffMs < 0;

  if (isPastDeadline) {
    const overdueMinutes = Math.floor(Math.abs(diffMs) / 60000);
    const overdueHours = Math.floor(overdueMinutes / 60);
    const overdueDays = Math.floor(overdueHours / 24);
    const overdueText =
      overdueDays > 0
        ? `Lewat ${overdueDays} hari`
        : overdueHours > 0
          ? `Lewat ${overdueHours} jam`
          : `Lewat ${Math.max(1, overdueMinutes)} menit`;

    return {
      isPastDeadline: true,
      canSubmit: Boolean(params.izinkanTerlambat),
      isLate: true,
      remainingLabel: params.izinkanTerlambat
        ? `${overdueText} (masih diterima terlambat)`
        : `${overdueText} (tenggat berakhir)`,
    };
  }

  const remainMinutes = Math.floor(diffMs / 60000);
  const remainHours = Math.floor(remainMinutes / 60);
  const remainDays = Math.floor(remainHours / 24);
  const remainingLabel =
    remainDays > 0
      ? `Sisa ${remainDays} hari ${remainHours % 24} jam`
      : remainHours > 0
        ? `Sisa ${remainHours} jam ${remainMinutes % 60} menit`
        : `Sisa ${Math.max(1, remainMinutes)} menit`;

  return {
    isPastDeadline: false,
    canSubmit: true,
    isLate: false,
    remainingLabel,
  };
}

export function formatFileSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "-";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/**
 * Mencegah Excel Formula Injection pada teks bebas hasil input pengguna.
 */
export function sanitizeExcelCell(value?: string | null): string {
  const str = String(value ?? "").trim();
  if (!str) return "-";
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

/**
 * Membangun konfigurasi sheet Excel bergaya SIMESA (tema navy) untuk rekap nilai satu tugas LMS.
 */
export function buildLmsGradesExportConfig(params: {
  assignment: Pick<
    LmsAssignmentDto,
    "judul" | "kelas" | "mapel" | "periode" | "teacherName" | "batasWaktu" | "skorMaksimal"
  >;
  rows: LmsStudentSubmissionRow[];
}): StyledSheetConfig {
  const { assignment, rows } = params;

  const gradedValues = rows
    .map((r) => r.submission?.nilai)
    .filter((n): n is number => typeof n === "number" && Number.isFinite(n));
  const avgScore =
    gradedValues.length > 0
      ? Number(
          (
            gradedValues.reduce((acc, cur) => acc + cur, 0) /
            gradedValues.length
          ).toFixed(2)
        )
      : "-";

  const mappedRows: Array<Record<string, ExcelCellValue>> = rows.map((row, idx) => {
    const sub = row.submission;
    const statusLabel = !sub
      ? "Belum Mengumpulkan"
      : sub.status === "Dinilai"
        ? sub.isLate
          ? "Dinilai (Terlambat)"
          : "Dinilai"
        : sub.status;

    return {
      No: idx + 1,
      NIS: row.nis,
      NamaSiswa: sanitizeExcelCell(row.namaLengkap),
      Kelas: row.isTransferredClass
        ? `${row.kelasSaatIni} (Pindah Kelas)`
        : row.kelasSaatIni,
      Status: statusLabel,
      WaktuKumpul: sub ? formatWibDateTime(sub.submittedAt) : "-",
      Lampiran: sub?.fileName
        ? sanitizeExcelCell(sub.fileName)
        : sub?.tautanJawaban
          ? sanitizeExcelCell(sub.tautanJawaban)
          : "-",
      Nilai:
        sub && typeof sub.nilai === "number" && Number.isFinite(sub.nilai)
          ? sub.nilai
          : "-",
      UmpanBalik: sub?.umpanBalik ? sanitizeExcelCell(sub.umpanBalik) : "-",
    };
  });

  return {
    name: `Nilai ${assignment.kelas}`,
    title: `REKAP NILAI TUGAS LMS - ${assignment.judul}`,
    theme: "navy",
    landscape: true,
    metadata: [
      { label: "Kelas", value: assignment.kelas },
      { label: "Mata Pelajaran", value: assignment.mapel },
      { label: "Periode", value: assignment.periode },
      { label: "Guru Pengampu", value: assignment.teacherName },
      { label: "Tenggat", value: formatWibDateTime(assignment.batasWaktu) },
      { label: "Skor Maksimal", value: String(assignment.skorMaksimal) },
    ],
    columns: [
      { key: "No", header: "No", width: 7, align: "center" },
      { key: "NIS", header: "NIS", width: 15, align: "center", numFmt: "@" },
      { key: "NamaSiswa", header: "Nama Siswa", minWidth: 26, align: "left" },
      { key: "Kelas", header: "Kelas", width: 16, align: "center" },
      { key: "Status", header: "Status Pengumpulan", width: 20, align: "center" },
      { key: "WaktuKumpul", header: "Waktu Pengumpulan", width: 26, align: "center" },
      { key: "Lampiran", header: "Berkas atau Tautan", minWidth: 24, maxWidth: 38, align: "left", wrapText: true },
      {
        key: "Nilai",
        header: `Nilai (Maks ${assignment.skorMaksimal})`,
        width: 15,
        align: "center",
        semanticStyle: scoreCellStyle,
      },
      { key: "UmpanBalik", header: "Umpan Balik Guru", minWidth: 28, maxWidth: 44, align: "left", wrapText: true },
    ],
    rows: mappedRows,
    summaryRow: {
      No: "",
      NIS: "RINGKASAN",
      NamaSiswa: `Terkumpul: ${rows.filter((r) => r.submission).length} dari ${rows.length} siswa`,
      Kelas: "",
      Status: `Dinilai: ${gradedValues.length}`,
      WaktuKumpul: "",
      Lampiran: "Rata-rata Nilai",
      Nilai: avgScore,
      UmpanBalik: "",
    },
    footerNote:
      "Diekspor otomatis dari Modul Pembelajaran Daring (LMS) SIMESA SMK Penerbangan Dirgantara.",
  };
}

function pickLatestIso(dates: Array<string | null | undefined>): string | null {
  let latest: string | null = null;
  for (const d of dates) {
    if (!d) continue;
    if (!latest || d > latest) {
      latest = d;
    }
  }
  return latest;
}

/**
 * Menghitung KPI ringkas sisi Guru untuk daftar materi & tugas yang sudah difilter
 * (misalnya saat guru sedang membuka ruang kerja 1 mata pelajaran tertentu).
 */
export function computeTeacherScopedKpiStats(
  materials: readonly Pick<LmsMaterialDto, "id">[],
  assignments: readonly Pick<
    LmsAssignmentDto,
    "status" | "totalSiswaKelas" | "submittedCount" | "gradedCount"
  >[]
): LmsKpiStats {
  const nonDraftAsgs = assignments.filter((a) => a.status !== "Draf");
  const expectedSubmissions = nonDraftAsgs.reduce(
    (acc, a) => acc + Math.max(a.totalSiswaKelas ?? 0, a.submittedCount ?? 0),
    0
  );
  const nonDraftSubmitted = nonDraftAsgs.reduce(
    (acc, a) => acc + (a.submittedCount ?? 0),
    0
  );
  const totalPengumpulan = assignments.reduce(
    (acc, a) => acc + (a.submittedCount ?? 0),
    0
  );
  const menungguDinilai = assignments.reduce(
    (acc, a) => acc + Math.max(0, (a.submittedCount ?? 0) - (a.gradedCount ?? 0)),
    0
  );
  const tingkatPengumpulanPersen =
    expectedSubmissions > 0
      ? Math.min(100, Math.round((nonDraftSubmitted / expectedSubmissions) * 100))
      : 0;

  return {
    totalMateri: materials.length,
    materiTerpublikasi: materials.length,
    totalTugas: assignments.length,
    tugasAktif: assignments.filter((a) => a.status === "Aktif").length,
    menungguDinilai,
    totalPengumpulan,
    tingkatPengumpulanPersen,
  };
}

/**
 * Menghitung KPI ringkas sisi Siswa untuk daftar materi & tugas pada 1 mata pelajaran.
 */
export function computeStudentScopedKpiStats(
  materials: readonly Pick<LmsMaterialDto, "id">[],
  assignments: readonly Pick<
    LmsAssignmentDto,
    "kelas" | "status" | "mySubmission"
  >[],
  studentClass?: string | null
): LmsKpiStats {
  const activeCurrentClass = assignments.filter(
    (a) => a.status === "Aktif" && (!studentClass || a.kelas === studentClass)
  );
  const tugasBelumDikumpulkan = activeCurrentClass.filter(
    (a) => !a.mySubmission
  ).length;
  const submitted = assignments.filter((a) => Boolean(a.mySubmission));
  const gradedScores = submitted
    .map((a) =>
      a.mySubmission?.status === "Dinilai" ? a.mySubmission.nilai : null
    )
    .filter((n): n is number => typeof n === "number" && Number.isFinite(n));
  const rataRataNilai =
    gradedScores.length > 0
      ? Number(
          (
            gradedScores.reduce((acc, cur) => acc + cur, 0) /
            gradedScores.length
          ).toFixed(1)
        )
      : null;

  return {
    totalMateri: materials.length,
    materiTerpublikasi: materials.length,
    totalTugas: assignments.length,
    tugasAktif: activeCurrentClass.length,
    menungguDinilai: submitted.filter(
      (a) => a.mySubmission?.status !== "Dinilai"
    ).length,
    totalPengumpulan: submitted.length,
    tingkatPengumpulanPersen:
      assignments.length > 0
        ? Math.min(100, Math.round((submitted.length / assignments.length) * 100))
        : 0,
    tugasBelumDikumpulkan,
    rataRataNilai,
  };
}

/**
 * Membangun daftar kartu progres per Mata Pelajaran untuk halaman Course Hub Guru.
 * (Opsi A: 1 kartu per mata pelajaran, dengan daftar kelas yang diampu di dalam kartu).
 */
export function buildTeacherSubjectCards(params: {
  teachingScope: readonly LmsTeachingScopeItem[];
  materials: readonly LmsMaterialDto[];
  assignments: readonly LmsAssignmentDto[];
  kelasFilter?: string;
}): LmsTeacherSubjectCard[] {
  const { teachingScope, materials, assignments, kelasFilter } = params;
  const activeKelas =
    kelasFilter && kelasFilter !== "all" ? kelasFilter : null;

  const classMap = new Map<string, Set<string>>();
  for (const item of teachingScope) {
    if (activeKelas && item.kelas !== activeKelas) continue;
    const set = classMap.get(item.mapel) ?? new Set<string>();
    set.add(item.kelas);
    classMap.set(item.mapel, set);
  }

  for (const m of materials) {
    if (activeKelas && m.kelas !== activeKelas) continue;
    const set = classMap.get(m.mapel) ?? new Set<string>();
    set.add(m.kelas);
    classMap.set(m.mapel, set);
  }
  for (const a of assignments) {
    if (activeKelas && a.kelas !== activeKelas) continue;
    const set = classMap.get(a.mapel) ?? new Set<string>();
    set.add(a.kelas);
    classMap.set(a.mapel, set);
  }

  const subjectNames = Array.from(classMap.keys()).sort((a, b) =>
    a.localeCompare(b, "id")
  );

  return subjectNames.map((mapel) => {
    const mapelMaterials = materials.filter(
      (m) => m.mapel === mapel && (!activeKelas || m.kelas === activeKelas)
    );
    const mapelAssignments = assignments.filter(
      (a) => a.mapel === mapel && (!activeKelas || a.kelas === activeKelas)
    );
    const kpi = computeTeacherScopedKpiStats(mapelMaterials, mapelAssignments);
    const expectedSubmissions = mapelAssignments
      .filter((a) => a.status !== "Draf")
      .reduce((acc, a) => acc + (a.totalSiswaKelas ?? 0), 0);
    const classes = Array.from(classMap.get(mapel) ?? []).sort((a, b) =>
      a.localeCompare(b, "id", { numeric: true })
    );
    const lastUpdatedAt = pickLatestIso([
      ...mapelMaterials.map((m) => m.updatedAt),
      ...mapelAssignments.map((a) => a.updatedAt),
    ]);

    return {
      mapel,
      classes,
      totalMateri: kpi.totalMateri,
      totalTugas: kpi.totalTugas,
      tugasAktif: kpi.tugasAktif,
      menungguDinilai: kpi.menungguDinilai,
      totalPengumpulan: kpi.totalPengumpulan,
      expectedSubmissions,
      tingkatPengumpulanPersen: kpi.tingkatPengumpulanPersen,
      lastUpdatedAt,
    };
  });
}

/**
 * Membangun daftar kartu progres per Mata Pelajaran untuk halaman Course Hub Siswa.
 */
export function buildStudentSubjectCards(params: {
  subjects: readonly string[];
  subjectTeachers?: Readonly<Record<string, string>>;
  materials: readonly LmsMaterialDto[];
  assignments: readonly LmsAssignmentDto[];
  studentClass?: string | null;
}): LmsStudentSubjectCard[] {
  const { subjects, subjectTeachers, materials, assignments, studentClass } =
    params;

  const subjectSet = new Set<string>();
  for (const s of subjects) {
    if (s.trim()) subjectSet.add(s.trim());
  }
  for (const m of materials) {
    if (m.mapel.trim()) subjectSet.add(m.mapel.trim());
  }
  for (const a of assignments) {
    if (a.mapel.trim()) subjectSet.add(a.mapel.trim());
  }

  const sortedSubjects = Array.from(subjectSet).sort((a, b) =>
    a.localeCompare(b, "id")
  );

  return sortedSubjects.map((mapel) => {
    const mapelMaterials = materials.filter((m) => m.mapel === mapel);
    const mapelAssignments = assignments.filter((a) => a.mapel === mapel);
    const kpi = computeStudentScopedKpiStats(
      mapelMaterials,
      mapelAssignments,
      studentClass
    );
    const fallbackTeacher =
      mapelMaterials[0]?.teacherName || mapelAssignments[0]?.teacherName || null;
    const teacherName = subjectTeachers?.[mapel] || fallbackTeacher;
    const lastUpdatedAt = pickLatestIso([
      ...mapelMaterials.map((m) => m.updatedAt),
      ...mapelAssignments.map((a) => a.updatedAt),
    ]);

    return {
      mapel,
      teacherName,
      totalMateri: kpi.totalMateri,
      totalTugas: kpi.totalTugas,
      tugasAktif: kpi.tugasAktif,
      tugasBelumDikumpulkan: kpi.tugasBelumDikumpulkan ?? 0,
      tugasTerkumpul: kpi.totalPengumpulan,
      rataRataNilai: kpi.rataRataNilai ?? null,
      lastUpdatedAt,
    };
  });
}
