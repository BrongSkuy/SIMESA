import { describe, it, expect } from "vitest";
import {
  calculateDisciplineScore,
  isAttendanceCriteria,
  isDisciplineCriteria,
} from "@/lib/spk-utils";
import { calculateActiveViolationPoints } from "@/lib/violations";

describe("SPK Simple Additive Weighting (SAW) Logic Unit Tests", () => {
  it("should normalize criteria scores correctly using Benefit formula: Rij = Xij / max(Xj)", () => {
    const rawScores = [80, 90, 100, 70];
    const maxVal = Math.max(...rawScores);

    expect(maxVal).toBe(100);

    const normalized = rawScores.map((score) => (maxVal > 0 ? score / maxVal : 0));
    expect(normalized).toEqual([0.8, 0.9, 1.0, 0.7]);
  });

  it("should handle division by zero safely when max score across all students is 0", () => {
    const rawScores = [0, 0, 0];
    const maxVal = Math.max(...rawScores, 0);

    const normalized = rawScores.map((score) => (maxVal > 0 ? score / maxVal : 0));
    expect(normalized).toEqual([0, 0, 0]);
  });

  it("should compute final SAW composite score correctly with 100% total weight", () => {
    // 5 criteria configured in SIMESA:
    // C1: Kehadiran (30% -> 0.30, Otomatis)
    // C2: Nilai Akademik (25% -> 0.25, Manual)
    // C3: Kedisiplinan (20% -> 0.20, Otomatis dari Buku Poin)
    // C4: Sikap & Perilaku (15% -> 0.15, Manual)
    // C5: Keaktifan (10% -> 0.10, Manual)
    const weights = [0.30, 0.25, 0.20, 0.15, 0.10];
    const totalWeight = weights.reduce((sum, w) => sum + w, 0);
    expect(Math.round(totalWeight * 100)).toBe(100);

    // Student A: perfect on all criteria (1.0 normalized)
    const normalizedStudentA = [1.0, 1.0, 1.0, 1.0, 1.0];
    const scoreA = normalizedStudentA.reduce((sum, norm, i) => sum + norm * weights[i], 0);
    expect(scoreA).toBeCloseTo(1.0, 5);

    // Student B: mixed normalized scores [0.8, 0.9, 0.7, 0.85, 0.6]
    const normalizedStudentB = [0.8, 0.9, 0.7, 0.85, 0.6];
    const scoreB = normalizedStudentB.reduce((sum, norm, i) => sum + norm * weights[i], 0);
    expect(scoreB).toBeCloseTo(0.7925, 4);
    expect(Number((scoreB * 100).toFixed(2))).toBe(79.25);
  });

  it("should rank students descending by score and use alphabetical tie-breaker", () => {
    const students = [
      { id: "1", namaLengkap: "Budi", rawScore: 0.85 },
      { id: "2", namaLengkap: "Andi", rawScore: 0.85 },
      { id: "3", namaLengkap: "Citra", rawScore: 0.92 },
      { id: "4", namaLengkap: "Deni", rawScore: 0.70 },
    ];

    students.sort((a, b) => b.rawScore - a.rawScore || a.namaLengkap.localeCompare(b.namaLengkap));

    expect(students.map((s) => s.namaLengkap)).toEqual([
      "Citra", // 0.92
      "Andi",  // 0.85 (tie, alphabetical first)
      "Budi",  // 0.85
      "Deni",  // 0.70
    ]);
  });
});

describe("Integrasi Buku Poin ke Kriteria SPK Kedisiplinan", () => {
  it("mengonversi poin aktif ke skor Benefit 0-100 dengan ambang default SP 3 = 100", () => {
    expect(calculateDisciplineScore(0, 100)).toBe(100);
    expect(calculateDisciplineScore(10, 100)).toBe(90);
    expect(calculateDisciplineScore(30, 100)).toBe(70);
    expect(calculateDisciplineScore(50, 100)).toBe(50);
    expect(calculateDisciplineScore(75, 100)).toBe(25);
    expect(calculateDisciplineScore(100, 100)).toBe(0);
    expect(calculateDisciplineScore(145, 100)).toBe(0);
  });

  it("menyesuaikan secara proporsional bila batas SP 3 sekolah diubah", () => {
    // SP 3 dilonggarkan ke 200 -> 50 poin memotong 25%, skor = 75
    expect(calculateDisciplineScore(50, 200)).toBe(75);
    expect(calculateDisciplineScore(100, 200)).toBe(50);
    // SP 3 diperketat ke 50 -> 25 poin memotong 50%, skor = 50
    expect(calculateDisciplineScore(25, 50)).toBe(50);
    // Pembulatan 2 desimal untuk pembagi non-genap (mis. SP 3 = 150, poin = 20 -> 86.67)
    expect(calculateDisciplineScore(20, 150)).toBe(86.67);
  });

  it("menangani input negatif, NaN, atau batas SP 3 tidak valid dengan aman", () => {
    expect(calculateDisciplineScore(-10, 100)).toBe(100);
    expect(calculateDisciplineScore(Number.NaN, 100)).toBe(100);
    expect(calculateDisciplineScore(25, 0)).toBe(75); // fallback ke default 100
    expect(calculateDisciplineScore(25, -50)).toBe(75);
  });

  it("membedakan kriteria otomatis Kehadiran vs Kedisiplinan tanpa tertukar", () => {
    const kehadiran = { namaKriteria: "Kehadiran", tipe: "Otomatis" };
    const kedisiplinan = { namaKriteria: "Kedisiplinan", tipe: "Otomatis" };
    const akademik = { namaKriteria: "Nilai Akademik", tipe: "Manual" };
    const kedisiplinanManual = { namaKriteria: "Kedisiplinan", tipe: "Manual" };

    expect(isAttendanceCriteria(kehadiran)).toBe(true);
    expect(isDisciplineCriteria(kehadiran)).toBe(false);

    expect(isAttendanceCriteria(kedisiplinan)).toBe(false);
    expect(isDisciplineCriteria(kedisiplinan)).toBe(true);

    expect(isAttendanceCriteria(akademik)).toBe(false);
    expect(isDisciplineCriteria(akademik)).toBe(false);
    expect(isDisciplineCriteria(kedisiplinanManual)).toBe(false);
  });

  it("memulihkan skor Kedisiplinan ketika pelanggaran berstatus Selesai Dibina", () => {
    const violations = [
      { poin: 15, status: "Selesai Dibina" },
      { poin: 10, status: "Tercatat" },
      { poin: 20, status: "Diproses BK" },
    ];
    const activePoints = calculateActiveViolationPoints(violations);
    expect(activePoints).toBe(30);
    expect(calculateDisciplineScore(activePoints, 100)).toBe(70);

    // Setelah seluruh kasus selesai dibina, skor kembali 100
    const allResolved = violations.map((v) => ({ ...v, status: "Selesai Dibina" }));
    expect(calculateDisciplineScore(calculateActiveViolationPoints(allResolved), 100)).toBe(100);
  });
});
