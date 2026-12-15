/**
 * Client-safe constants, types, privacy helpers (K-Anonymity & Anti-Differencing),
 * scoring calculators, and Excel dataset builders for Feedback dan Evaluasi Guru (Fitur 11).
 *
 * Standar copywriting SIMESA:
 * - Bebas simbol garis miring ('/'), bullet mentah, maupun em-dash pada teks antarmuka.
 * - Hanya memakai istilah 'siswa' dan 'siswi'.
 */

import type {
  ExcelCellValue,
  StyledSheetConfig,
} from "@/lib/excel-styled";

export const EVALUATION_ASPECTS = [
  "Penguasaan Materi",
  "Cara Mengajar",
  "Kedisiplinan dan Kehadiran",
  "Sikap dan Komunikasi",
] as const;

export type EvaluationAspect = (typeof EVALUATION_ASPECTS)[number];

export const MIN_ANONYMITY_RESPONDENTS = 3;

export const LIKERT_SCALE_OPTIONS = [
  {
    value: 1 as const,
    label: "Sangat Kurang",
    shortLabel: "1",
    description: "Belum memenuhi harapan pembelajaran",
  },
  {
    value: 2 as const,
    label: "Kurang",
    shortLabel: "2",
    description: "Masih memerlukan banyak perbaikan",
  },
  {
    value: 3 as const,
    label: "Cukup",
    shortLabel: "3",
    description: "Cukup baik namun masih dapat ditingkatkan",
  },
  {
    value: 4 as const,
    label: "Baik",
    shortLabel: "4",
    description: "Sudah terlaksana dengan baik dan jelas",
  },
  {
    value: 5 as const,
    label: "Sangat Baik",
    shortLabel: "5",
    description: "Sangat memuaskan dan menjadi teladan",
  },
] as const;

export type LikertScoreValue = (typeof LIKERT_SCALE_OPTIONS)[number]["value"];

export interface DefaultEvaluationQuestionSeed {
  urutan: number;
  aspek: EvaluationAspect;
  pertanyaan: string;
}

/**
 * 8 pertanyaan baku awal (2 pertanyaan seimbang per masing-masing 4 aspek evaluasi).
 */
export const DEFAULT_EVALUATION_QUESTIONS: readonly DefaultEvaluationQuestionSeed[] =
  [
    {
      urutan: 1,
      aspek: "Penguasaan Materi",
      pertanyaan:
        "Guru menguasai materi pelajaran dan mampu menjelaskan konsep secara runtut serta mudah dipahami.",
    },
    {
      urutan: 2,
      aspek: "Penguasaan Materi",
      pertanyaan:
        "Guru mampu menghubungkan materi pelajaran dengan contoh nyata atau praktik kejuruan yang relevan.",
    },
    {
      urutan: 3,
      aspek: "Cara Mengajar",
      pertanyaan:
        "Guru menggunakan metode dan media pembelajaran yang menarik serta mendorong keaktifan siswa di kelas.",
    },
    {
      urutan: 4,
      aspek: "Cara Mengajar",
      pertanyaan:
        "Guru memberikan umpan balik yang jelas atas tugas, ujian, maupun pertanyaan siswa.",
    },
    {
      urutan: 5,
      aspek: "Kedisiplinan dan Kehadiran",
      pertanyaan:
        "Guru hadir tepat waktu sesuai jadwal pelajaran dan memanfaatkan waktu belajar secara efektif.",
    },
    {
      urutan: 6,
      aspek: "Kedisiplinan dan Kehadiran",
      pertanyaan:
        "Guru konsisten menegakkan tata tertib kelas serta bersikap adil dalam penilaian.",
    },
    {
      urutan: 7,
      aspek: "Sikap dan Komunikasi",
      pertanyaan:
        "Guru berkomunikasi dengan sopan, ramah, dan menghargai pendapat setiap siswa.",
    },
    {
      urutan: 8,
      aspek: "Sikap dan Komunikasi",
      pertanyaan:
        "Guru memberikan motivasi dan bimbingan belajar ketika siswa mengalami kesulitan memahami materi.",
    },
  ] as const;

export type EvaluationWindowStatus =
  | "OPEN"
  | "UPCOMING"
  | "CLOSED"
  | "NO_ACTIVE_PERIOD";

export type EvaluationPeriodStatus =
  | "Aktif Berjalan"
  | "Terjadwal"
  | "Berakhir"
  | "Nonaktif";

export type EvaluationPredicate =
  | "Sangat Baik"
  | "Baik"
  | "Cukup"
  | "Perlu Pembinaan";

export type SegmentSuppressionReason =
  | null
  | "KURANG_DARI_BATAS"
  | "PERLINDUNGAN_SELISIH";

export interface EvaluationAnswerSnapshot {
  questionId: string;
  aspek: EvaluationAspect;
  urutan: number;
  skor: number;
}

export interface EvaluationPeriodItem {
  id: string;
  namaPeriode: string;
  periodeAkademik: string;
  tanggalMulai: string;
  tanggalSelesai: string;
  deskripsi: string | null;
  isActive: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  statusJadwal: EvaluationPeriodStatus;
  windowStatus: EvaluationWindowStatus;
  totalResponses: number;
  totalTargets: number;
  participationRate: number;
}

export interface EvaluationQuestionItem {
  id: string;
  urutan: number;
  aspek: EvaluationAspect;
  pertanyaan: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  usedInResponses?: boolean;
}

export interface StudentEvaluationTargetItem {
  teacherId: string;
  teacherName: string;
  teacherNip: string;
  teacherFoto: string | null;
  mapel: string;
  kelas: string;
  sudahDinilai: boolean;
  submittedAt: string | null;
}

export interface StudentEvaluationTargetsPayload {
  student: {
    id: string;
    nis: string;
    namaLengkap: string;
    kelas: string;
    status: "aktif" | "nonaktif";
  } | null;
  activePeriod: {
    id: string;
    namaPeriode: string;
    periodeAkademik: string;
    tanggalMulai: string;
    tanggalSelesai: string;
    deskripsi: string | null;
    isActive: boolean;
  } | null;
  windowStatus: EvaluationWindowStatus;
  statusJadwal: EvaluationPeriodStatus;
  windowMessage: string;
  questions: EvaluationQuestionItem[];
  targets: StudentEvaluationTargetItem[];
  summary: {
    totalTarget: number;
    sudahDinilai: number;
    belumDinilai: number;
    persentaseSelesai: number;
  };
}

export interface EvaluationAspectScore {
  aspek: EvaluationAspect;
  rataRata: number | null;
  jumlahJawaban: number;
}

export interface EvaluationLikertBucket {
  skor: LikertScoreValue;
  label: string;
  jumlah: number;
  persentase: number;
}

export interface EvaluationQuestionScore {
  questionId: string;
  urutan: number;
  aspek: EvaluationAspect;
  pertanyaan: string;
  rataRata: number | null;
  jumlahJawaban: number;
}

export interface TeacherSegmentReport {
  mapel: string;
  kelas: string;
  totalResponden: number;
  targetSiswa: number;
  persentasePartisipasi: number;
  isProtected: boolean;
  suppressionReason: SegmentSuppressionReason;
  rataRataSkor: number | null;
  predikat: EvaluationPredicate | null;
  aspectScores: EvaluationAspectScore[] | null;
}

export interface TeacherEvaluationReportItem {
  teacherId: string;
  teacherName: string;
  teacherNip: string;
  teacherFoto: string | null;
  teacherStatus: "aktif" | "nonaktif";
  mapelList: string[];
  kelasList: string[];
  totalResponden: number;
  targetEvaluasi: number;
  persentasePartisipasi: number;
  isAnonymityProtected: boolean;
  minimalResponden: number;
  rataRataSkor: number | null;
  predikat: EvaluationPredicate | null;
  aspectScores: EvaluationAspectScore[] | null;
  likertDistribution: EvaluationLikertBucket[] | null;
  questionScores: EvaluationQuestionScore[] | null;
  segments: TeacherSegmentReport[];
  saranAnonim: string[];
}

export interface ClassParticipationReport {
  kelas: string;
  jumlahSiswaAktif: number;
  totalTargetEvaluasi: number;
  totalSelesai: number;
  persentasePartisipasi: number;
}

export interface TeacherTrendPoint {
  periodId: string;
  namaPeriode: string;
  periodeAkademik: string;
  tanggalMulai: string;
  totalResponden: number;
  isAnonymityProtected: boolean;
  rataRataSkor: number | null;
}

export interface EvaluationReportKpi {
  rataRataSekolah: number | null;
  predikatSekolah: EvaluationPredicate | null;
  totalRespons: number;
  totalTarget: number;
  tingkatPartisipasi: number;
  guruTerbuka: number;
  totalGuruAktif: number;
}

export interface EvaluationReportPayload {
  scope: "school" | "self";
  selectedPeriod: EvaluationPeriodItem | null;
  periods: EvaluationPeriodItem[];
  kpi: EvaluationReportKpi;
  schoolAspectScores: EvaluationAspectScore[];
  teachers: TeacherEvaluationReportItem[];
  classParticipation: ClassParticipationReport[];
  selfTeacher: TeacherEvaluationReportItem | null;
  selfTrend: TeacherTrendPoint[];
}

const BULAN_ID = [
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
] as const;

export function roundScore(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

export function isValidIsoDateString(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((value || "").trim());
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

export function formatEvaluationDateId(dateStr?: string | null): string {
  if (!dateStr) return "-";
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr.trim());
  if (!match) return dateStr;
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  if (monthIdx < 0 || monthIdx > 11) return dateStr;
  return `${day} ${BULAN_ID[monthIdx]} ${year}`;
}

export function formatEvaluationDateRange(
  start?: string | null,
  end?: string | null
): string {
  if (!start || !end) return "-";
  return `${formatEvaluationDateId(start)} sampai ${formatEvaluationDateId(end)}`;
}

export function evaluatePeriodWindowStatus(
  period: {
    isActive: boolean;
    tanggalMulai: string;
    tanggalSelesai: string;
  } | null,
  todayWib: string
): {
  windowStatus: EvaluationWindowStatus;
  statusJadwal: EvaluationPeriodStatus;
  message: string;
} {
  if (!period) {
    return {
      windowStatus: "NO_ACTIVE_PERIOD",
      statusJadwal: "Nonaktif",
      message:
        "Belum ada periode evaluasi pengajaran guru yang dibuka saat ini.",
    };
  }
  if (!period.isActive) {
    return {
      windowStatus: "NO_ACTIVE_PERIOD",
      statusJadwal: "Nonaktif",
      message: "Periode evaluasi ini sedang ditutup oleh administrator.",
    };
  }
  if (todayWib < period.tanggalMulai) {
    return {
      windowStatus: "UPCOMING",
      statusJadwal: "Terjadwal",
      message: `Pengisian evaluasi akan dibuka mulai ${formatEvaluationDateId(period.tanggalMulai)}.`,
    };
  }
  if (todayWib > period.tanggalSelesai) {
    return {
      windowStatus: "CLOSED",
      statusJadwal: "Berakhir",
      message: `Masa pengisian evaluasi telah berakhir pada ${formatEvaluationDateId(period.tanggalSelesai)}.`,
    };
  }
  return {
    windowStatus: "OPEN",
    statusJadwal: "Aktif Berjalan",
    message: `Pengisian evaluasi sedang dibuka sampai ${formatEvaluationDateId(period.tanggalSelesai)}.`,
  };
}

export function getEvaluationPredicate(
  score: number | null | undefined
): EvaluationPredicate | null {
  if (score === null || score === undefined || !Number.isFinite(score)) {
    return null;
  }
  if (score >= 4.25) return "Sangat Baik";
  if (score >= 3.5) return "Baik";
  if (score >= 2.5) return "Cukup";
  return "Perlu Pembinaan";
}

export function getEvaluationPredicateBadgeClass(
  predikat: EvaluationPredicate | null
): string {
  switch (predikat) {
    case "Sangat Baik":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "Baik":
      return "bg-blue-50 text-blue-700 border-blue-200";
    case "Cukup":
      return "bg-amber-50 text-amber-800 border-amber-200";
    case "Perlu Pembinaan":
      return "bg-rose-50 text-rose-700 border-rose-200";
    default:
      return "bg-slate-100 text-slate-600 border-slate-200";
  }
}

export function getPeriodStatusBadgeClass(
  status: EvaluationPeriodStatus
): string {
  switch (status) {
    case "Aktif Berjalan":
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    case "Terjadwal":
      return "bg-blue-50 text-blue-700 border-blue-200";
    case "Berakhir":
      return "bg-amber-50 text-amber-800 border-amber-200";
    case "Nonaktif":
    default:
      return "bg-slate-100 text-slate-600 border-slate-200";
  }
}

export function getEvaluationAspectStyle(aspek: EvaluationAspect): {
  badge: string;
  hex: string;
  barClass: string;
} {
  switch (aspek) {
    case "Penguasaan Materi":
      return {
        badge: "bg-indigo-50 text-indigo-700 border-indigo-200",
        hex: "#4f46e5",
        barClass: "bg-indigo-600",
      };
    case "Cara Mengajar":
      return {
        badge: "bg-blue-50 text-blue-700 border-blue-200",
        hex: "#2563eb",
        barClass: "bg-blue-600",
      };
    case "Kedisiplinan dan Kehadiran":
      return {
        badge: "bg-amber-50 text-amber-800 border-amber-200",
        hex: "#d97706",
        barClass: "bg-amber-500",
      };
    case "Sikap dan Komunikasi":
      return {
        badge: "bg-emerald-50 text-emerald-700 border-emerald-200",
        hex: "#059669",
        barClass: "bg-emerald-600",
      };
  }
}

export function calculateAverageScore(scores: readonly number[]): number {
  const valid = scores.filter((s) => Number.isFinite(s) && s >= 1 && s <= 5);
  if (valid.length === 0) return 0;
  const total = valid.reduce((sum, v) => sum + v, 0);
  return roundScore(total / valid.length);
}

export function calculateAspectAverages(
  answers: readonly EvaluationAnswerSnapshot[]
): EvaluationAspectScore[] {
  const buckets = new Map<EvaluationAspect, number[]>();
  for (const aspek of EVALUATION_ASPECTS) {
    buckets.set(aspek, []);
  }
  for (const ans of answers) {
    if (
      buckets.has(ans.aspek) &&
      Number.isFinite(ans.skor) &&
      ans.skor >= 1 &&
      ans.skor <= 5
    ) {
      buckets.get(ans.aspek)!.push(ans.skor);
    }
  }

  return EVALUATION_ASPECTS.map((aspek) => {
    const vals = buckets.get(aspek) || [];
    return {
      aspek,
      rataRata: vals.length > 0 ? calculateAverageScore(vals) : null,
      jumlahJawaban: vals.length,
    };
  });
}

export function calculateLikertDistribution(
  answers: readonly EvaluationAnswerSnapshot[]
): EvaluationLikertBucket[] {
  const counts: Record<LikertScoreValue, number> = {
    1: 0,
    2: 0,
    3: 0,
    4: 0,
    5: 0,
  };
  let total = 0;
  for (const ans of answers) {
    const rounded = Math.round(ans.skor) as LikertScoreValue;
    if (rounded >= 1 && rounded <= 5) {
      counts[rounded] += 1;
      total += 1;
    }
  }

  return LIKERT_SCALE_OPTIONS.map((opt) => ({
    skor: opt.value,
    label: opt.label,
    jumlah: counts[opt.value],
    persentase: total > 0 ? roundScore((counts[opt.value] / total) * 100) : 0,
  }));
}

/**
 * Menerapkan K-Anonymity (>= minRespondents) beserta Complementary Suppression
 * (Anti-Differencing Guard) pada daftar segmen (mapel, kelas) milik seorang guru.
 *
 * - Segmen dengan responden < minRespondents selalu disembunyikan (KURANG_DARI_BATAS).
 * - Bila terdapat tepat 1 segmen tersupresi dengan responden > 0 dan minimal 1 segmen terbuka,
 *   1 segmen terbuka dengan jumlah responden paling kecil ikut disupresi pelengkap
 *   (PERLINDUNGAN_SELISIH) agar nilai segmen tunggal tidak dapat dihitung balik dari total guru.
 */
export function applySegmentKAnonymity(
  rawSegments: readonly TeacherSegmentReport[],
  minRespondents = MIN_ANONYMITY_RESPONDENTS
): TeacherSegmentReport[] {
  const step1 = rawSegments.map((seg) => {
    if (seg.totalResponden < minRespondents) {
      return {
        ...seg,
        isProtected: true,
        suppressionReason: "KURANG_DARI_BATAS" as SegmentSuppressionReason,
        rataRataSkor: null,
        predikat: null,
        aspectScores: null,
      };
    }
    return {
      ...seg,
      isProtected: false,
      suppressionReason: null as SegmentSuppressionReason,
    };
  });

  const suppressedNonZero = step1.filter(
    (seg) => seg.isProtected && seg.totalResponden > 0
  );
  const openSegments = step1.filter((seg) => !seg.isProtected);

  if (suppressedNonZero.length === 1 && openSegments.length >= 1) {
    // Pilih 1 segmen terbuka dengan responden terkecil (tie-breaker deterministik berdasarkan mapel + kelas)
    let targetIdx = -1;
    for (let i = 0; i < step1.length; i++) {
      const seg = step1[i];
      if (seg.isProtected) continue;
      if (targetIdx === -1) {
        targetIdx = i;
        continue;
      }
      const curr = step1[targetIdx];
      if (
        seg.totalResponden < curr.totalResponden ||
        (seg.totalResponden === curr.totalResponden &&
          `${seg.mapel}::${seg.kelas}`.localeCompare(
            `${curr.mapel}::${curr.kelas}`,
            "id"
          ) < 0)
      ) {
        targetIdx = i;
      }
    }

    if (targetIdx >= 0) {
      step1[targetIdx] = {
        ...step1[targetIdx],
        isProtected: true,
        suppressionReason: "PERLINDUNGAN_SELISIH",
        rataRataSkor: null,
        predikat: null,
        aspectScores: null,
      };
    }
  }

  return step1;
}

function fnv1aHash(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Mengacak urutan saran anonim secara deterministik berdasarkan kunci periode + guru + teks
 * agar urutan tampil tidak pernah berkorelasi dengan urutan kronologis pengisian siswa.
 */
export function deterministicShuffleFeedback(
  entries: readonly { id: string; text: string }[],
  seedKey: string
): string[] {
  return [...entries]
    .filter((entry) => entry.text.trim().length > 0)
    .map((entry) => ({
      text: entry.text.trim(),
      rank: fnv1aHash(`${seedKey}::${entry.id}::${entry.text.trim()}`),
    }))
    .sort((a, b) => a.rank - b.rank || a.text.localeCompare(b.text, "id"))
    .map((item) => item.text);
}

const FORBIDDEN_RESPONSE_PII_KEYS = [
  "studentId",
  "student_id",
  "userId",
  "user_id",
  "receiptId",
  "receipt_id",
  "ipAddress",
  "ip_address",
  "nis",
  "namaSiswa",
] as const;

/**
 * Invarian privasi Zero-Link: memastikan objek respons evaluasi tidak pernah
 * membawa kolom identitas siswa maupun alamat IP.
 */
export function assertResponsePayloadZeroPii(
  payload: Record<string, unknown>
): void {
  for (const key of FORBIDDEN_RESPONSE_PII_KEYS) {
    if (key in payload && payload[key] !== undefined) {
      throw new Error(
        `Pelanggaran privasi Zero-Link: kolom terlarang '${key}' ditemukan pada respons anonim.`
      );
    }
  }
}

/**
 * Mencegah CSV atau Excel Formula Injection (sel berawalan =, +, -, @, tab, CR).
 */
export function sanitizeEvaluationExcelCell(
  value: ExcelCellValue
): ExcelCellValue {
  if (typeof value !== "string") return value;
  const trimmed = value.trimStart();
  if (/^[=+\-@\t\r]/.test(trimmed)) {
    return `'${value}`;
  }
  return value;
}

export function buildEvaluationExcelSheets(
  report: EvaluationReportPayload
): StyledSheetConfig[] {
  const periodLabel = report.selectedPeriod
    ? `${report.selectedPeriod.namaPeriode} (${report.selectedPeriod.periodeAkademik})`
    : "Belum Ada Periode";
  const dateRangeLabel = report.selectedPeriod
    ? formatEvaluationDateRange(
        report.selectedPeriod.tanggalMulai,
        report.selectedPeriod.tanggalSelesai
      )
    : "-";

  // Sheet 1: Rekap Evaluasi Guru
  const teacherRows: Array<Record<string, ExcelCellValue>> = report.teachers.map(
    (t, idx) => {
      const getAspekVal = (aspek: EvaluationAspect): ExcelCellValue => {
        if (t.isAnonymityProtected || !t.aspectScores) return "Terkunci";
        const found = t.aspectScores.find((a) => a.aspek === aspek);
        return found?.rataRata ?? "-";
      };
      return {
        No: idx + 1,
        NIP: t.teacherNip,
        NamaGuru: sanitizeEvaluationExcelCell(t.teacherName),
        MataPelajaran: sanitizeEvaluationExcelCell(
          t.mapelList.length > 0 ? t.mapelList.join(", ") : "-"
        ),
        Responden: t.totalResponden,
        Target: t.targetEvaluasi,
        Partisipasi: `${t.persentasePartisipasi}%`,
        PenguasaanMateri: getAspekVal("Penguasaan Materi"),
        CaraMengajar: getAspekVal("Cara Mengajar"),
        Kedisiplinan: getAspekVal("Kedisiplinan dan Kehadiran"),
        SikapKomunikasi: getAspekVal("Sikap dan Komunikasi"),
        RataRata: t.isAnonymityProtected
          ? "Terkunci (Kurang dari 3 Responden)"
          : (t.rataRataSkor ?? "-"),
        Predikat: t.isAnonymityProtected
          ? "Terkunci"
          : (t.predikat ?? "-"),
      };
    }
  );

  // Sheet 2: Rincian Mapel dan Kelas (mematuhi K-Anonymity + anti-differencing)
  const segmentRows: Array<Record<string, ExcelCellValue>> = [];
  for (const t of report.teachers) {
    for (const seg of t.segments) {
      const statusPrivasi = seg.isProtected
        ? seg.suppressionReason === "PERLINDUNGAN_SELISIH"
          ? "Terkunci (Perlindungan Selisih Privasi)"
          : `Terkunci (Kurang dari ${MIN_ANONYMITY_RESPONDENTS} Responden)`
        : "Terbuka";
      segmentRows.push({
        NamaGuru: sanitizeEvaluationExcelCell(t.teacherName),
        MataPelajaran: sanitizeEvaluationExcelCell(seg.mapel),
        Kelas: sanitizeEvaluationExcelCell(seg.kelas),
        Responden: seg.totalResponden,
        TargetSiswa: seg.targetSiswa,
        Partisipasi: `${seg.persentasePartisipasi}%`,
        RataRata: seg.isProtected ? "Terkunci" : (seg.rataRataSkor ?? "-"),
        Predikat: seg.isProtected ? "Terkunci" : (seg.predikat ?? "-"),
        StatusPrivasi: statusPrivasi,
      });
    }
  }

  // Sheet 3: Partisipasi per Kelas
  const classRows: Array<Record<string, ExcelCellValue>> =
    report.classParticipation.map((cls, idx) => ({
      No: idx + 1,
      Kelas: sanitizeEvaluationExcelCell(cls.kelas),
      SiswaAktif: cls.jumlahSiswaAktif,
      TargetEvaluasi: cls.totalTargetEvaluasi,
      SelesaiDiisi: cls.totalSelesai,
      Partisipasi: `${cls.persentasePartisipasi}%`,
    }));

  // Sheet 4: Umpan Balik Anonim (khusus guru yang memenuhi >= 3 responden, tanpa identitas siswa/kelas/waktu)
  const feedbackRows: Array<Record<string, ExcelCellValue>> = [];
  for (const t of report.teachers) {
    if (t.isAnonymityProtected) continue;
    t.saranAnonim.forEach((saran, idx) => {
      feedbackRows.push({
        NamaGuru: sanitizeEvaluationExcelCell(t.teacherName),
        UrutanAcak: idx + 1,
        SaranAnonim: sanitizeEvaluationExcelCell(saran),
      });
    });
  }

  return [
    {
      name: "Rekap Evaluasi Guru",
      title: "Laporan Rekapitulasi Evaluasi Pengajaran Guru",
      subtitle: "SMK Penerbangan Dirghantara",
      theme: "royal",
      landscape: true,
      metadata: [
        { label: "Periode Evaluasi", value: periodLabel },
        { label: "Jadwal Pengisian", value: dateRangeLabel },
        {
          label: "Rata-Rata Sekolah",
          value:
            report.kpi.rataRataSekolah !== null
              ? `${report.kpi.rataRataSekolah.toFixed(2)} dari 5.00`
              : "Belum Memenuhi Ambang Minimal",
        },
        {
          label: "Partisipasi Pengisian",
          value: `${report.kpi.totalRespons} dari ${report.kpi.totalTarget} (${report.kpi.tingkatPartisipasi}%)`,
        },
      ],
      columns: [
        { key: "No", header: "No", width: 6, align: "center" },
        { key: "NIP", header: "NIP", width: 18, align: "center", numFmt: "@" },
        { key: "NamaGuru", header: "Nama Guru", minWidth: 26, align: "left" },
        {
          key: "MataPelajaran",
          header: "Mata Pelajaran",
          minWidth: 24,
          align: "left",
          wrapText: true,
        },
        { key: "Responden", header: "Responden", width: 12, align: "center" },
        { key: "Target", header: "Target", width: 10, align: "center" },
        { key: "Partisipasi", header: "Partisipasi", width: 13, align: "center" },
        {
          key: "PenguasaanMateri",
          header: "Penguasaan Materi",
          width: 17,
          align: "center",
        },
        {
          key: "CaraMengajar",
          header: "Cara Mengajar",
          width: 15,
          align: "center",
        },
        {
          key: "Kedisiplinan",
          header: "Kedisiplinan",
          width: 14,
          align: "center",
        },
        {
          key: "SikapKomunikasi",
          header: "Sikap Komunikasi",
          width: 17,
          align: "center",
        },
        { key: "RataRata", header: "Skor Akhir", width: 18, align: "center" },
        { key: "Predikat", header: "Predikat", width: 16, align: "center" },
      ],
      rows: teacherRows,
      footerNote: `Perlindungan Privasi Anonim aktif: skor dan saran guru dengan kurang dari ${MIN_ANONYMITY_RESPONDENTS} responden disembunyikan.`,
    },
    {
      name: "Rincian Mapel dan Kelas",
      title: "Rincian Evaluasi per Mata Pelajaran dan Kelas",
      subtitle: periodLabel,
      theme: "royal",
      landscape: true,
      columns: [
        { key: "NamaGuru", header: "Nama Guru", minWidth: 24, align: "left" },
        {
          key: "MataPelajaran",
          header: "Mata Pelajaran",
          minWidth: 20,
          align: "left",
        },
        { key: "Kelas", header: "Kelas", width: 12, align: "center" },
        { key: "Responden", header: "Responden", width: 12, align: "center" },
        { key: "TargetSiswa", header: "Target Siswa", width: 14, align: "center" },
        { key: "Partisipasi", header: "Partisipasi", width: 13, align: "center" },
        { key: "RataRata", header: "Rata-Rata Skor", width: 15, align: "center" },
        { key: "Predikat", header: "Predikat", width: 16, align: "center" },
        {
          key: "StatusPrivasi",
          header: "Status Privasi",
          minWidth: 28,
          align: "left",
        },
      ],
      rows: segmentRows,
    },
    {
      name: "Partisipasi Kelas",
      title: "Rekapitulasi Partisipasi Pengisian Evaluasi per Kelas",
      subtitle: periodLabel,
      theme: "royal",
      landscape: false,
      columns: [
        { key: "No", header: "No", width: 6, align: "center" },
        { key: "Kelas", header: "Kelas", width: 14, align: "center" },
        { key: "SiswaAktif", header: "Siswa Aktif", width: 14, align: "center" },
        {
          key: "TargetEvaluasi",
          header: "Target Evaluasi",
          width: 16,
          align: "center",
        },
        {
          key: "SelesaiDiisi",
          header: "Selesai Diisi",
          width: 15,
          align: "center",
        },
        { key: "Partisipasi", header: "Partisipasi", width: 14, align: "center" },
      ],
      rows: classRows,
    },
    {
      name: "Umpan Balik Anonim",
      title: "Kumpulan Saran dan Masukan Anonim Siswa",
      subtitle: `${periodLabel} (Diurutkan acak tanpa identitas siswa maupun kelas)`,
      theme: "royal",
      landscape: true,
      columns: [
        { key: "NamaGuru", header: "Nama Guru", minWidth: 26, align: "left" },
        { key: "UrutanAcak", header: "No", width: 8, align: "center" },
        {
          key: "SaranAnonim",
          header: "Saran dan Masukan Anonim",
          minWidth: 52,
          maxWidth: 80,
          align: "left",
          wrapText: true,
        },
      ],
      rows: feedbackRows,
    },
  ];
}
