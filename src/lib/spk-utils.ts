import { SANCTION_THRESHOLDS } from "./violations";

export interface SpkCriteriaLike {
  namaKriteria: string;
  tipe?: string | null;
}

/**
 * Mengidentifikasi kriteria SPK otomatis Kehadiran secara eksplisit.
 */
export function isAttendanceCriteria(criteria: SpkCriteriaLike): boolean {
  return (
    criteria.tipe === "Otomatis" &&
    criteria.namaKriteria.toLowerCase().includes("kehadiran")
  );
}

/**
 * Mengidentifikasi kriteria SPK otomatis Kedisiplinan (terhubung ke Buku Poin).
 */
export function isDisciplineCriteria(criteria: SpkCriteriaLike): boolean {
  return (
    criteria.tipe === "Otomatis" &&
    criteria.namaKriteria.toLowerCase().includes("kedisiplinan")
  );
}

/**
 * Konversi Linear Cost-to-Benefit (Demerit-to-Score Scaling):
 * Nilai awal 100, berkurang proporsional sesuai persentase poin pelanggaran aktif
 * terhadap batas maksimal SP 3 sekolah, dengan batas bawah 0.
 *
 * Contoh (default SP_3 = 100):
 * - 0 poin aktif  -> 100
 * - 15 poin aktif -> 85
 * - 50 poin aktif -> 50
 * - >= 100 poin   -> 0
 */
export function calculateDisciplineScore(
  activeViolationPoints: number,
  maxThresholdSp3: number = SANCTION_THRESHOLDS.SP_3
): number {
  const safePoints =
    Number.isFinite(activeViolationPoints) && activeViolationPoints > 0
      ? activeViolationPoints
      : 0;
  const safeMax =
    Number.isFinite(maxThresholdSp3) && maxThresholdSp3 > 0
      ? maxThresholdSp3
      : SANCTION_THRESHOLDS.SP_3;

  const rawScore = 100 - (safePoints / safeMax) * 100;
  if (rawScore <= 0) return 0;
  if (rawScore >= 100) return 100;
  return Number(rawScore.toFixed(2));
}

export const DISCIPLINE_SCORING_EXPLANATION =
  "Nilai awal 100, berkurang proporsional sesuai poin pelanggaran aktif terhadap batas SP 3 sekolah (minimal 0).";
