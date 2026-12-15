import { describe, it, expect } from "vitest";
import { canAccessNavHref, computeModuleAccess } from "../rbac";
import {
  DEFAULT_EVALUATION_QUESTIONS,
  EVALUATION_ASPECTS,
  MIN_ANONYMITY_RESPONDENTS,
  applySegmentKAnonymity,
  assertResponsePayloadZeroPii,
  buildEvaluationExcelSheets,
  calculateAspectAverages,
  calculateAverageScore,
  calculateLikertDistribution,
  deterministicShuffleFeedback,
  evaluatePeriodWindowStatus,
  getEvaluationPredicate,
  isValidIsoDateString,
  sanitizeEvaluationExcelCell,
  type EvaluationAnswerSnapshot,
  type EvaluationReportPayload,
  type TeacherSegmentReport,
} from "../evaluations";

describe("Feedback dan Evaluasi Guru Helpers (Fitur 11)", () => {
  describe("DEFAULT_EVALUATION_QUESTIONS (8 pertanyaan seimbang 4 aspek)", () => {
    it("memiliki tepat 8 pertanyaan baku dengan 2 pertanyaan untuk masing-masing 4 aspek", () => {
      expect(DEFAULT_EVALUATION_QUESTIONS).toHaveLength(8);
      for (const aspek of EVALUATION_ASPECTS) {
        const count = DEFAULT_EVALUATION_QUESTIONS.filter(
          (q) => q.aspek === aspek
        ).length;
        expect(count).toBe(2);
      }
    });
  });

  describe("Kalkulasi Skor Likert, 4 Aspek, Distribusi, dan Predikat", () => {
    const sampleAnswers: EvaluationAnswerSnapshot[] = [
      { questionId: "q1", aspek: "Penguasaan Materi", urutan: 1, skor: 5 },
      { questionId: "q2", aspek: "Penguasaan Materi", urutan: 2, skor: 4 },
      { questionId: "q3", aspek: "Cara Mengajar", urutan: 3, skor: 4 },
      { questionId: "q4", aspek: "Cara Mengajar", urutan: 4, skor: 3 },
      {
        questionId: "q5",
        aspek: "Kedisiplinan dan Kehadiran",
        urutan: 5,
        skor: 5,
      },
      {
        questionId: "q6",
        aspek: "Kedisiplinan dan Kehadiran",
        urutan: 6,
        skor: 5,
      },
      { questionId: "q7", aspek: "Sikap dan Komunikasi", urutan: 7, skor: 4 },
      { questionId: "q8", aspek: "Sikap dan Komunikasi", urutan: 8, skor: 2 },
    ];

    it("menghitung rata-rata keseluruhan dibulatkan 2 desimal", () => {
      expect(calculateAverageScore(sampleAnswers.map((a) => a.skor))).toBe(4);
      expect(calculateAverageScore([5, 4, 4])).toBe(4.33);
      expect(calculateAverageScore([])).toBe(0);
    });

    it("menghitung rata-rata untuk seluruh 4 aspek secara akurat", () => {
      const aspects = calculateAspectAverages(sampleAnswers);
      expect(aspects).toHaveLength(4);
      expect(
        aspects.find((a) => a.aspek === "Penguasaan Materi")?.rataRata
      ).toBe(4.5);
      expect(aspects.find((a) => a.aspek === "Cara Mengajar")?.rataRata).toBe(
        3.5
      );
      expect(
        aspects.find((a) => a.aspek === "Kedisiplinan dan Kehadiran")?.rataRata
      ).toBe(5);
      expect(
        aspects.find((a) => a.aspek === "Sikap dan Komunikasi")?.rataRata
      ).toBe(3);
    });

    it("menghitung distribusi skala 1 sampai 5 beserta persentase", () => {
      const dist = calculateLikertDistribution(sampleAnswers);
      expect(dist).toHaveLength(5);
      expect(dist.find((b) => b.skor === 5)?.jumlah).toBe(3);
      expect(dist.find((b) => b.skor === 4)?.jumlah).toBe(3);
      expect(dist.find((b) => b.skor === 3)?.jumlah).toBe(1);
      expect(dist.find((b) => b.skor === 2)?.jumlah).toBe(1);
      expect(dist.find((b) => b.skor === 1)?.jumlah).toBe(0);
    });

    it("memetakan predikat mutu sesuai batas skor", () => {
      expect(getEvaluationPredicate(4.5)).toBe("Sangat Baik");
      expect(getEvaluationPredicate(4.25)).toBe("Sangat Baik");
      expect(getEvaluationPredicate(3.8)).toBe("Baik");
      expect(getEvaluationPredicate(3.0)).toBe("Cukup");
      expect(getEvaluationPredicate(2.1)).toBe("Perlu Pembinaan");
      expect(getEvaluationPredicate(null)).toBeNull();
    });
  });

  describe("Invarian Zero-Link PII (Privasi Anonim)", () => {
    it("meloloskan objek respons anonim tanpa kolom identitas siswa", () => {
      const validResponse = {
        evaluationPeriodId: "period-1",
        teacherId: "teacher-1",
        mapel: "Matematika",
        kelas: "X-A",
        answersJson: "[]",
        rataRataSkor: 4.5,
        saranAnonim: "Penjelasan sangat mudah dipahami.",
        createdAt: "2026-12-15",
      };
      expect(() => assertResponsePayloadZeroPii(validResponse)).not.toThrow();
      expect("studentId" in validResponse).toBe(false);
      expect("userId" in validResponse).toBe(false);
      expect("ipAddress" in validResponse).toBe(false);
    });

    it("menolak tegas jika ada kolom studentId, userId, receiptId, atau ipAddress pada objek respons", () => {
      for (const forbidden of [
        "studentId",
        "userId",
        "receiptId",
        "ipAddress",
        "nis",
      ]) {
        expect(() =>
          assertResponsePayloadZeroPii({
            evaluationPeriodId: "p1",
            teacherId: "t1",
            [forbidden]: "leak-value",
          })
        ).toThrow(/Pelanggaran privasi Zero-Link/);
      }
    });
  });

  describe("K-Anonymity (>= 3 Responden) & Complementary Anti-Differencing", () => {
    const makeSegment = (
      mapel: string,
      kelas: string,
      totalResponden: number,
      skor = 4.2
    ): TeacherSegmentReport => ({
      mapel,
      kelas,
      totalResponden,
      targetSiswa: 5,
      persentasePartisipasi: (totalResponden / 5) * 100,
      isProtected: false,
      suppressionReason: null,
      rataRataSkor: skor,
      predikat: getEvaluationPredicate(skor),
      aspectScores: [],
    });

    it("mengunci seluruh segmen yang memiliki kurang dari 3 responden", () => {
      const result = applySegmentKAnonymity(
        [makeSegment("IPA", "X-A", 2), makeSegment("IPA", "X-B", 1)],
        MIN_ANONYMITY_RESPONDENTS
      );
      expect(result.every((s) => s.isProtected)).toBe(true);
      expect(result.every((s) => s.rataRataSkor === null)).toBe(true);
      expect(result.every((s) => s.suppressionReason === "KURANG_DARI_BATAS")).toBe(
        true
      );
    });

    it("membuka penuh seluruh segmen apabila tidak ada segmen yang kurang dari 3 responden", () => {
      const result = applySegmentKAnonymity([
        makeSegment("Bahasa Indonesia", "X-B", 4, 4.6),
        makeSegment("Bahasa Inggris", "XI-A", 3, 4.1),
      ]);
      expect(result.every((s) => !s.isProtected)).toBe(true);
      expect(result[0].rataRataSkor).toBe(4.6);
      expect(result[1].rataRataSkor).toBe(4.1);
    });

    it("membuka segmen >= 3 apabila terdapat minimal 2 segmen tersupresi (bebas differencing)", () => {
      const result = applySegmentKAnonymity([
        makeSegment("Matematika", "X-A", 4, 4.5),
        makeSegment("Matematika", "XI-A", 4, 4.3),
        makeSegment("Fisika", "X-A", 2, 3.9),
        makeSegment("Fisika", "XI-A", 1, 4.0),
      ]);
      expect(result[0].isProtected).toBe(false);
      expect(result[1].isProtected).toBe(false);
      expect(result[2].isProtected).toBe(true);
      expect(result[2].suppressionReason).toBe("KURANG_DARI_BATAS");
      expect(result[3].isProtected).toBe(true);
      expect(result[3].suppressionReason).toBe("KURANG_DARI_BATAS");
    });

    it("menerapkan complementary suppression saat tepat 1 segmen tersupresi agar tidak bisa dihitung balik", () => {
      const result = applySegmentKAnonymity([
        makeSegment("Matematika", "X-A", 5, 4.6),
        makeSegment("Matematika", "XI-A", 3, 4.2),
        makeSegment("Fisika", "X-A", 1, 3.5),
      ]);
      // Segmen Fisika X-A (1) -> KURANG_DARI_BATAS
      expect(result[2].isProtected).toBe(true);
      expect(result[2].suppressionReason).toBe("KURANG_DARI_BATAS");
      // Segmen terbuka terkecil Matematika XI-A (3) -> PERLINDUNGAN_SELISIH
      expect(result[1].isProtected).toBe(true);
      expect(result[1].suppressionReason).toBe("PERLINDUNGAN_SELISIH");
      expect(result[1].rataRataSkor).toBeNull();
      // Segmen terbesar Matematika X-A (5) tetap terbuka
      expect(result[0].isProtected).toBe(false);
      expect(result[0].rataRataSkor).toBe(4.6);
    });
  });

  describe("Validasi Tanggal Kalender & Jendela Periode WIB", () => {
    it("memvalidasi tanggal kalender ISO secara ketat", () => {
      expect(isValidIsoDateString("2026-12-15")).toBe(true);
      expect(isValidIsoDateString("2026-02-28")).toBe(true);
      expect(isValidIsoDateString("2026-02-30")).toBe(false);
      expect(isValidIsoDateString("2026-13-01")).toBe(false);
      expect(isValidIsoDateString("15-12-2026")).toBe(false);
    });

    it("menentukan status OPEN, UPCOMING, CLOSED, dan NO_ACTIVE_PERIOD secara akurat", () => {
      expect(evaluatePeriodWindowStatus(null, "2026-12-15").windowStatus).toBe(
        "NO_ACTIVE_PERIOD"
      );
      expect(
        evaluatePeriodWindowStatus(
          {
            isActive: false,
            tanggalMulai: "2026-12-01",
            tanggalSelesai: "2026-12-30",
          },
          "2026-12-15"
        ).windowStatus
      ).toBe("NO_ACTIVE_PERIOD");
      expect(
        evaluatePeriodWindowStatus(
          {
            isActive: true,
            tanggalMulai: "2026-12-20",
            tanggalSelesai: "2026-12-30",
          },
          "2026-12-15"
        ).windowStatus
      ).toBe("UPCOMING");
      expect(
        evaluatePeriodWindowStatus(
          {
            isActive: true,
            tanggalMulai: "2026-12-01",
            tanggalSelesai: "2026-12-10",
          },
          "2026-12-15"
        ).windowStatus
      ).toBe("CLOSED");
      expect(
        evaluatePeriodWindowStatus(
          {
            isActive: true,
            tanggalMulai: "2026-12-01",
            tanggalSelesai: "2026-12-30",
          },
          "2026-12-15"
        ).windowStatus
      ).toBe("OPEN");
    });
  });

  describe("Pengacakan Saran Anonim & Sanitasi Excel", () => {
    it("mengacak saran secara deterministik namun tidak bergantung urutan input", () => {
      const a = [
        { id: "id-1", text: "Saran satu" },
        { id: "id-2", text: "Saran dua" },
        { id: "id-3", text: "Saran tiga" },
      ];
      const reversed = [...a].reverse();
      expect(deterministicShuffleFeedback(a, "seed-1")).toEqual(
        deterministicShuffleFeedback(reversed, "seed-1")
      );
    });

    it("menetralkan awalan formula Excel berbahaya", () => {
      expect(sanitizeEvaluationExcelCell("=SUM(A1:A5)")).toBe("'=SUM(A1:A5)");
      expect(sanitizeEvaluationExcelCell("+CMD|' /C calc'!A0")).toBe(
        "'+CMD|' /C calc'!A0"
      );
      expect(sanitizeEvaluationExcelCell("-2+3")).toBe("'-2+3");
      expect(sanitizeEvaluationExcelCell("@admin")).toBe("'@admin");
      expect(sanitizeEvaluationExcelCell("Materi sangat baik")).toBe(
        "Materi sangat baik"
      );
    });

    it("membangun 4 sheet Excel bertema royal dan menyembunyikan skor guru < 3 responden", () => {
      const mockReport: EvaluationReportPayload = {
        scope: "school",
        selectedPeriod: {
          id: "p1",
          namaPeriode: "Evaluasi Genap",
          periodeAkademik: "2025/2026-Genap",
          tanggalMulai: "2026-12-01",
          tanggalSelesai: "2026-12-30",
          deskripsi: null,
          isActive: true,
          createdBy: "Admin",
          createdAt: "2026-12-01T00:00:00Z",
          updatedAt: "2026-12-01T00:00:00Z",
          statusJadwal: "Aktif Berjalan",
          windowStatus: "OPEN",
          totalResponses: 5,
          totalTargets: 10,
          participationRate: 50,
        },
        periods: [],
        kpi: {
          rataRataSekolah: 4.5,
          predikatSekolah: "Sangat Baik",
          totalRespons: 5,
          totalTarget: 10,
          tingkatPartisipasi: 50,
          guruTerbuka: 1,
          totalGuruAktif: 2,
        },
        schoolAspectScores: [],
        teachers: [
          {
            teacherId: "t1",
            teacherName: "Budi Santoso, S.Pd.",
            teacherNip: "197601012005",
            teacherFoto: null,
            teacherStatus: "aktif",
            mapelList: ["Matematika"],
            kelasList: ["X-A"],
            totalResponden: 4,
            targetEvaluasi: 5,
            persentasePartisipasi: 80,
            isAnonymityProtected: false,
            minimalResponden: 3,
            rataRataSkor: 4.5,
            predikat: "Sangat Baik",
            aspectScores: null,
            likertDistribution: null,
            questionScores: null,
            segments: [],
            saranAnonim: ["=malicious", "Sangat inspiratif"],
          },
          {
            teacherId: "t2",
            teacherName: "Ahmad Fauzi, S.Pd.",
            teacherNip: "199005202012",
            teacherFoto: null,
            teacherStatus: "aktif",
            mapelList: ["IPA"],
            kelasList: ["X-A"],
            totalResponden: 1,
            targetEvaluasi: 5,
            persentasePartisipasi: 20,
            isAnonymityProtected: true,
            minimalResponden: 3,
            rataRataSkor: null,
            predikat: null,
            aspectScores: null,
            likertDistribution: null,
            questionScores: null,
            segments: [],
            saranAnonim: [],
          },
        ],
        classParticipation: [],
        selfTeacher: null,
        selfTrend: [],
      };

      const sheets = buildEvaluationExcelSheets(mockReport);
      expect(sheets).toHaveLength(4);
      expect(sheets.every((s) => s.theme === "royal")).toBe(true);
      expect(sheets[0].rows[1].RataRata).toBe(
        "Terkunci (Kurang dari 3 Responden)"
      );
      expect(sheets[3].rows[0].SaranAnonim).toBe("'=malicious");
    });
  });

  describe("Matriks RBAC 11 Peran SIMESA (Evaluasi Guru)", () => {
    it("memberikan akses kelola penuh hanya untuk SUPERADMIN dan ADMIN", () => {
      for (const role of ["SUPERADMIN", "ADMIN"] as const) {
        const access = computeModuleAccess([role]);
        expect(access.canViewEvaluationManagement).toBe(true);
        expect(access.canManageEvaluations).toBe(true);
        expect(canAccessNavHref("/admin/evaluasi-guru", access)).toBe(true);
      }
    });

    it("memberikan akses pantau read-only bagi KEPALA_SEKOLAH", () => {
      const access = computeModuleAccess(["KEPALA_SEKOLAH"]);
      expect(access.canViewEvaluationManagement).toBe(true);
      expect(access.canManageEvaluations).toBe(false);
      expect(canAccessNavHref("/admin/evaluasi-guru", access)).toBe(true);
    });

    it("memberikan akses evaluasi diri bagi seluruh kategori guru", () => {
      for (const role of [
        "GURU",
        "WALI_KELAS",
        "GURU_PIKET",
        "GURU_BK",
        "PEMBINA_EKSKUL",
      ] as const) {
        const access = computeModuleAccess([role]);
        expect(access.canViewOwnEvaluations).toBe(true);
        expect(access.canViewEvaluationManagement).toBe(false);
        expect(access.canSubmitEvaluations).toBe(false);
        expect(canAccessNavHref("/guru/evaluasi-guru", access)).toBe(true);
        expect(canAccessNavHref("/admin/evaluasi-guru", access)).toBe(false);
      }
    });

    it("memberikan akses isi kuesioner hanya bagi SISWA", () => {
      const access = computeModuleAccess(["SISWA"]);
      expect(access.canSubmitEvaluations).toBe(true);
      expect(access.canViewEvaluationManagement).toBe(false);
      expect(access.canViewOwnEvaluations).toBe(false);
      expect(canAccessNavHref("/siswa/evaluasi-guru", access)).toBe(true);
      expect(canAccessNavHref("/admin/evaluasi-guru", access)).toBe(false);
      expect(canAccessNavHref("/guru/evaluasi-guru", access)).toBe(false);
    });

    it("memblokir total akses STAF_PERPUS dan STAF_SARPRAS", () => {
      for (const role of ["STAF_PERPUS", "STAF_SARPRAS"] as const) {
        const access = computeModuleAccess([role]);
        expect(access.canViewEvaluationManagement).toBe(false);
        expect(access.canManageEvaluations).toBe(false);
        expect(access.canViewOwnEvaluations).toBe(false);
        expect(access.canSubmitEvaluations).toBe(false);
        expect(canAccessNavHref("/admin/evaluasi-guru", access)).toBe(false);
        expect(canAccessNavHref("/guru/evaluasi-guru", access)).toBe(false);
        expect(canAccessNavHref("/siswa/evaluasi-guru", access)).toBe(false);
      }
    });
  });
});
