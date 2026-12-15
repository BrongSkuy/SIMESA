/**
 * Full Scenario Seeder — Fitur 11 (Feedback dan Evaluasi Guru).
 *
 * Mengisi seluruh skenario Fitur 11 secara lengkap & realistis:
 * - 8 pertanyaan baku seimbang (2 pertanyaan untuk masing-masing 4 aspek evaluasi)
 * - 2 periode evaluasi:
 *   1. Arsip Semester Ganjil 2025/2026 (Nonaktif) untuk pengujian grafik tren lintas periode
 *   2. Aktif Semester Genap 2025/2026 (Aktif Berjalan, today - 7 hari s/d today + 14 hari WIB)
 * - Variasi K-Anonymity & Anti-Differencing nyata:
 *   - Budi Santoso: Matematika X-A (4), Matematika XI-A (4), Fisika X-A (2), Fisika XI-A (1)
 *     -> total guru terbuka, 2 segmen Matematika terbuka, 2 segmen Fisika terkunci aman.
 *     -> Siswa 2024001 (Andi Prasetyo) sudah menilai Matematika X-A, namun BELUM menilai Fisika X-A & IPA X-A.
 *   - Siti Rahayu: Bahasa Indonesia X-B (4) & Bahasa Inggris XI-A (3) -> terbuka penuh.
 *   - Ahmad Fauzi: IPA X-A (1) & IPA X-B (1) -> total 2 responden (< 3) -> Guru Terkunci K-Anonymity Penuh.
 *   - Dra. Endang Lestari (Guru BK murni): 0 mapel & 0 respons -> EmptyState.
 * - Audit log administratif modul EVALUASI_GURU (tanpa identitas submit siswa).
 *
 * Jalankan mandiri:
 *   npx tsx src/db/seed-evaluations-scenarios.ts --reset
 */
import "dotenv/config";
import { db } from "./index";
import * as schema from "./schema";
import * as authSchema from "./auth-schema";
import { asc } from "drizzle-orm";
import {
  ensureDefaultEvaluationQuestions,
  ensureEvaluationTables,
} from "../lib/evaluations-db";
import {
  assertResponsePayloadZeroPii,
  calculateAverageScore,
  type EvaluationAnswerSnapshot,
  type EvaluationAspect,
} from "../lib/evaluations";
import { getTodayWIB } from "../lib/utils";
import { addDaysWib } from "../lib/library";

function buildAnswerSnapshots(
  questions: Array<typeof schema.teacherEvaluationQuestions.$inferSelect>,
  scores: number[]
): EvaluationAnswerSnapshot[] {
  return questions.map((q, idx) => ({
    questionId: q.id,
    aspek: q.aspek as EvaluationAspect,
    urutan: q.urutan,
    skor: scores[idx % scores.length],
  }));
}

export async function seedEvaluationScenarios(options?: {
  reset?: boolean;
}): Promise<{
  insertedPeriods: number;
  insertedQuestions: number;
  insertedResponses: number;
}> {
  const shouldReset = Boolean(options?.reset);
  await ensureEvaluationTables();

  if (shouldReset) {
    console.log(
      "🧹 Mereset tabel Evaluasi Guru untuk pengisian skenario lengkap..."
    );
    await db.delete(schema.teacherEvaluationResponses);
    await db.delete(schema.teacherEvaluationReceipts);
    await db.delete(schema.teacherEvaluationPeriods);
    await db.delete(schema.teacherEvaluationQuestions);
  } else {
    const existingPeriods = await db
      .select({ id: schema.teacherEvaluationPeriods.id })
      .from(schema.teacherEvaluationPeriods)
      .limit(1)
      .all();
    if (existingPeriods.length > 0) {
      await ensureDefaultEvaluationQuestions();
      console.log("   ⏭️ Data Evaluasi Guru sudah tersedia, dilewati...");
      return {
        insertedPeriods: 0,
        insertedQuestions: 0,
        insertedResponses: 0,
      };
    }
  }

  await ensureDefaultEvaluationQuestions();

  const questions = await db
    .select()
    .from(schema.teacherEvaluationQuestions)
    .orderBy(asc(schema.teacherEvaluationQuestions.urutan))
    .all();

  const [allTeachers, allStudents, allUsers] = await Promise.all([
    db.select().from(schema.teachers).all(),
    db.select().from(schema.students).all(),
    db.select().from(authSchema.user).all(),
  ]);

  const adminUser =
    allUsers.find((u) => u.username === "admin001") ||
    allUsers.find((u) => u.username === "superadmin") ||
    allUsers[0];
  const adminName = adminUser?.name || "Administrator SIMESA";

  const todayWib = getTodayWIB();
  const nowIso = new Date().toISOString();

  // 1. Buat 2 Periode Evaluasi (Arsip Ganjil & Aktif Genap)
  const [archivedPeriod] = await db
    .insert(schema.teacherEvaluationPeriods)
    .values({
      namaPeriode: "Evaluasi Pengajaran Semester Ganjil 2025-2026",
      periodeAkademik: "2025/2026-Ganjil",
      tanggalMulai: addDaysWib(todayWib, -120),
      tanggalSelesai: addDaysWib(todayWib, -100),
      deskripsi:
        "Arsip evaluasi pengajaran akhir semester ganjil untuk pemantauan tren peningkatan kualitas belajar.",
      isActive: false,
      createdBy: adminName,
      createdAt: nowIso,
      updatedAt: nowIso,
    })
    .returning();

  const [activePeriod] = await db
    .insert(schema.teacherEvaluationPeriods)
    .values({
      namaPeriode: "Evaluasi Pengajaran Semester Genap 2025-2026",
      periodeAkademik: "2025/2026-Genap",
      tanggalMulai: addDaysWib(todayWib, -7),
      tanggalSelesai: addDaysWib(todayWib, 14),
      deskripsi:
        "Sampaikan penilaian Anda secara jujur, objektif, dan santun untuk membantu guru meningkatkan mutu pembelajaran di SMK Penerbangan Dirghantara.",
      isActive: true,
      createdBy: adminName,
      createdAt: nowIso,
      updatedAt: nowIso,
    })
    .returning();

  const guruBudi = allTeachers.find((t) => t.nip === "197601012005");
  const guruSiti = allTeachers.find((t) => t.nip === "198203152008");
  const guruAhmad = allTeachers.find((t) => t.nip === "199005202012");

  const kelasXA = allStudents
    .filter((s) => s.kelas === "X-A" && s.status === "aktif")
    .sort((a, b) => a.nis.localeCompare(b.nis));
  const kelasXB = allStudents
    .filter((s) => s.kelas === "X-B" && s.status === "aktif")
    .sort((a, b) => a.nis.localeCompare(b.nis));
  const kelasXIA = allStudents
    .filter((s) => s.kelas === "XI-A" && s.status === "aktif")
    .sort((a, b) => a.nis.localeCompare(b.nis));

  let insertedResponses = 0;

  const insertZeroLinkEntry = async (params: {
    periodId: string;
    student: typeof schema.students.$inferSelect | undefined;
    teacher: typeof schema.teachers.$inferSelect | undefined;
    mapel: string;
    scores: number[];
    saranAnonim: string | null;
    dateWib: string;
  }) => {
    if (!params.student || !params.teacher) return;
    const snapshots = buildAnswerSnapshots(questions, params.scores);
    const avg = calculateAverageScore(snapshots.map((a) => a.skor));

    const responseObj = {
      evaluationPeriodId: params.periodId,
      teacherId: params.teacher.id,
      mapel: params.mapel,
      kelas: params.student.kelas,
      answersJson: JSON.stringify(snapshots),
      rataRataSkor: avg,
      saranAnonim: params.saranAnonim,
      createdAt: params.dateWib,
    };
    assertResponsePayloadZeroPii(responseObj);

    await db.transaction(async (tx) => {
      await tx.insert(schema.teacherEvaluationReceipts).values({
        evaluationPeriodId: params.periodId,
        studentId: params.student!.id,
        teacherId: params.teacher!.id,
        mapel: params.mapel,
        submittedAt: params.dateWib,
      });
      await tx.insert(schema.teacherEvaluationResponses).values(responseObj);
    });
    insertedResponses += 1;
  };

  const archiveDate = addDaysWib(todayWib, -105);
  const recentDate1 = addDaysWib(todayWib, -3);
  const recentDate2 = addDaysWib(todayWib, -1);

  // 2. Isi data Arsip Ganjil (untuk grafik tren lintas periode bagi Budi & Siti)
  const ganjilBudiScores = [
    [4, 4, 4, 4, 5, 4, 4, 4],
    [4, 5, 4, 3, 4, 4, 4, 4],
    [5, 4, 4, 4, 5, 4, 5, 4],
    [4, 4, 3, 4, 4, 4, 4, 4],
  ];
  for (let i = 0; i < Math.min(4, kelasXA.length); i++) {
    await insertZeroLinkEntry({
      periodId: archivedPeriod.id,
      student: kelasXA[i],
      teacher: guruBudi,
      mapel: "Matematika",
      scores: ganjilBudiScores[i],
      saranAnonim:
        i === 0
          ? "Penjelasan konsep dasar sudah jelas, semoga contoh soal aplikasi penerbangan ditambah."
          : i === 2
            ? "Penyampaian materi terstruktur dan selalu hadir tepat waktu."
            : null,
      dateWib: archiveDate,
    });
  }

  const ganjilSitiScores = [
    [5, 4, 5, 4, 5, 5, 5, 4],
    [4, 4, 4, 4, 5, 4, 5, 5],
    [5, 5, 4, 5, 4, 5, 5, 5],
    [4, 4, 5, 4, 4, 4, 5, 4],
  ];
  for (let i = 0; i < Math.min(4, kelasXB.length); i++) {
    await insertZeroLinkEntry({
      periodId: archivedPeriod.id,
      student: kelasXB[i],
      teacher: guruSiti,
      mapel: "Bahasa Indonesia",
      scores: ganjilSitiScores[i],
      saranAnonim:
        i === 1
          ? "Sangat komunikatif dan mendorong siswa aktif berdiskusi di kelas."
          : null,
      dateWib: archiveDate,
    });
  }

  // 3. Isi data Periode Aktif Genap
  // 3a. Budi Santoso — Matematika X-A (4 responden >= 3, termasuk 2024001 Andi Prasetyo)
  const genapBudiMatXA: Array<{ scores: number[]; saran: string | null }> = [
    {
      scores: [5, 5, 5, 4, 5, 5, 5, 5],
      saran:
        "Penjelasan rumus sangat runtut dan contoh soal dikaitkan dengan perhitungan teknik penerbangan sehingga mudah dipahami.",
    },
    {
      scores: [5, 4, 4, 4, 5, 4, 4, 5],
      saran:
        "Bapak selalu hadir tepat waktu dan sabar membimbing saat kami kesulitan mengerjakan latihan soal.",
    },
    {
      scores: [4, 5, 4, 5, 5, 5, 4, 4],
      saran:
        "Mohon waktu pembahasan latihan soal sebelum ulangan harian bisa diperbanyak sedikit.",
    },
    {
      scores: [5, 4, 5, 4, 4, 5, 5, 4],
      saran: null,
    },
  ];
  for (let i = 0; i < Math.min(4, kelasXA.length); i++) {
    await insertZeroLinkEntry({
      periodId: activePeriod.id,
      student: kelasXA[i],
      teacher: guruBudi,
      mapel: "Matematika",
      scores: genapBudiMatXA[i].scores,
      saranAnonim: genapBudiMatXA[i].saran,
      dateWib: i < 2 ? recentDate1 : recentDate2,
    });
  }

  // 3b. Budi Santoso — Matematika XI-A (4 responden >= 3)
  const genapBudiMatXIA: Array<{ scores: number[]; saran: string | null }> = [
    {
      scores: [5, 4, 4, 5, 5, 5, 4, 5],
      saran:
        "Materi trigonometri disampaikan dengan sangat sistematis dan mudah diikuti.",
    },
    {
      scores: [4, 4, 4, 4, 5, 4, 5, 4],
      saran: null,
    },
    {
      scores: [5, 5, 4, 4, 5, 5, 4, 4],
      saran:
        "Sangat menguasai materi dan terbuka menerima pertanyaan di luar jam kelas.",
    },
    {
      scores: [4, 5, 5, 4, 4, 5, 5, 5],
      saran: null,
    },
  ];
  for (let i = 0; i < Math.min(4, kelasXIA.length); i++) {
    await insertZeroLinkEntry({
      periodId: activePeriod.id,
      student: kelasXIA[i],
      teacher: guruBudi,
      mapel: "Matematika",
      scores: genapBudiMatXIA[i].scores,
      saranAnonim: genapBudiMatXIA[i].saran,
      dateWib: recentDate2,
    });
  }

  // 3c. Budi Santoso — Fisika X-A (2 responden < 3, skip index 0 = 2024001 agar Andi bisa uji submit live!)
  const nonAndiXA = kelasXA.filter((s) => s.nis !== "2024001");
  for (let i = 0; i < Math.min(2, nonAndiXA.length); i++) {
    await insertZeroLinkEntry({
      periodId: activePeriod.id,
      student: nonAndiXA[i],
      teacher: guruBudi,
      mapel: "Fisika",
      scores: i === 0 ? [4, 4, 4, 4, 5, 4, 4, 4] : [5, 4, 4, 3, 5, 4, 4, 4],
      saranAnonim:
        i === 0
          ? "Praktikum aerodinamika di kelas Fisika sangat menarik, semoga alat peraga ditambah."
          : null,
      dateWib: recentDate2,
    });
  }

  // 3d. Budi Santoso — Fisika XI-A (1 responden < 3 -> 2 segmen Fisika terkunci aman tanpa celah differencing)
  if (kelasXIA[0]) {
    await insertZeroLinkEntry({
      periodId: activePeriod.id,
      student: kelasXIA[0],
      teacher: guruBudi,
      mapel: "Fisika",
      scores: [4, 5, 4, 4, 5, 4, 4, 4],
      saranAnonim: null,
      dateWib: recentDate2,
    });
  }

  // 3e. Siti Rahayu — Bahasa Indonesia X-B (4 responden >= 3)
  const genapSitiBindXB: Array<{ scores: number[]; saran: string | null }> = [
    {
      scores: [5, 5, 5, 5, 5, 5, 5, 5],
      saran:
        "Cara mengajar ibu sangat interaktif dan membuat kami lebih percaya diri saat presentasi di depan kelas.",
    },
    {
      scores: [5, 4, 5, 5, 5, 5, 5, 5],
      saran:
        "Umpan balik untuk tugas penulisan laporan sangat detail dan membantu perbaikan tata bahasa.",
    },
    {
      scores: [4, 5, 5, 4, 5, 4, 5, 5],
      saran: null,
    },
    {
      scores: [5, 5, 4, 5, 4, 5, 5, 4],
      saran:
        "Suasana belajar nyaman, ramah, dan menghargai setiap pendapat siswa.",
    },
  ];
  for (let i = 0; i < Math.min(4, kelasXB.length); i++) {
    await insertZeroLinkEntry({
      periodId: activePeriod.id,
      student: kelasXB[i],
      teacher: guruSiti,
      mapel: "Bahasa Indonesia",
      scores: genapSitiBindXB[i].scores,
      saranAnonim: genapSitiBindXB[i].saran,
      dateWib: recentDate1,
    });
  }

  // 3f. Siti Rahayu — Bahasa Inggris XI-A (3 responden >= 3)
  const genapSitiBingXIA: Array<{ scores: number[]; saran: string | null }> = [
    {
      scores: [5, 5, 4, 5, 5, 5, 5, 5],
      saran:
        "Latihan percakapan istilah aviasi berbahasa Inggris sangat bermanfaat untuk persiapan prakerin.",
    },
    {
      scores: [4, 5, 5, 4, 5, 4, 5, 4],
      saran: "Sesi listening dan speaking sangat seru dan mudah diikuti.",
    },
    {
      scores: [5, 4, 5, 5, 4, 5, 5, 5],
      saran: null,
    },
  ];
  for (let i = 0; i < Math.min(3, kelasXIA.length); i++) {
    await insertZeroLinkEntry({
      periodId: activePeriod.id,
      student: kelasXIA[i],
      teacher: guruSiti,
      mapel: "Bahasa Inggris",
      scores: genapSitiBingXIA[i].scores,
      saranAnonim: genapSitiBingXIA[i].saran,
      dateWib: recentDate2,
    });
  }

  // 3g. Ahmad Fauzi — Total hanya 2 responden (< 3) -> menguji Guru Terkunci K-Anonymity Penuh
  // (Skip 2024001 agar Andi juga belum menilai IPA X-A!)
  if (nonAndiXA[0]) {
    await insertZeroLinkEntry({
      periodId: activePeriod.id,
      student: nonAndiXA[0],
      teacher: guruAhmad,
      mapel: "IPA",
      scores: [4, 4, 4, 4, 4, 4, 5, 4],
      saranAnonim:
        "Penjelasan praktikum cukup baik, semoga modul ringkasan dibagikan lebih awal.",
      dateWib: recentDate2,
    });
  }
  if (kelasXB[0]) {
    await insertZeroLinkEntry({
      periodId: activePeriod.id,
      student: kelasXB[0],
      teacher: guruAhmad,
      mapel: "IPA",
      scores: [4, 4, 3, 4, 4, 4, 4, 4],
      saranAnonim: null,
      dateWib: recentDate2,
    });
  }

  // 4. Catat riwayat aktivitas administratif modul EVALUASI_GURU (NOL data siswa!)
  await db.insert(schema.activityLogs).values([
    {
      userId: adminUser?.id || "seed-admin",
      userName: adminName,
      userRole: "admin",
      action: "CREATE",
      module: "EVALUASI_GURU",
      targetId: activePeriod.id,
      targetName: activePeriod.namaPeriode,
      description: `Membuka periode evaluasi pengajaran ${activePeriod.namaPeriode} (${activePeriod.periodeAkademik}) dengan 8 pertanyaan baku`,
      details: JSON.stringify({
        periodeAkademik: activePeriod.periodeAkademik,
        questionCount: questions.length,
        isActive: true,
      }),
      ipAddress: "127.0.0.1",
      createdAt: nowIso,
    },
  ]);

  console.log(
    `   ✅ Seeded Evaluasi Guru: 2 periode, ${questions.length} pertanyaan baku, dan ${insertedResponses} respons anonim Zero-Link`
  );

  return {
    insertedPeriods: 2,
    insertedQuestions: questions.length,
    insertedResponses,
  };
}

const isDirectRun =
  typeof process !== "undefined" &&
  process.argv[1] &&
  process.argv[1]
    .replace(/\\/g, "/")
    .endsWith("src/db/seed-evaluations-scenarios.ts");

if (isDirectRun) {
  const shouldReset = process.argv.includes("--reset");
  seedEvaluationScenarios({ reset: shouldReset })
    .then(() => process.exit(0))
    .catch((err) => {
      console.error("❌ Evaluation scenarios seed failed:", err);
      process.exit(1);
    });
}
