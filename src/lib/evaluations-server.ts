import { db } from "@/db";
import {
  classes,
  students,
  subjects,
  teacherEvaluationPeriods,
  teacherEvaluationQuestions,
  teacherEvaluationReceipts,
  teacherEvaluationResponses,
  teachers,
} from "@/db/schema";
import { and, asc, desc, eq } from "drizzle-orm";
import { getTodayWIB } from "@/lib/utils";
import type { RequestAuthContext } from "@/lib/rbac-server";
import {
  ensureDefaultEvaluationQuestions,
  ensureEvaluationTables,
} from "@/lib/evaluations-db";
import {
  EVALUATION_ASPECTS,
  MIN_ANONYMITY_RESPONDENTS,
  applySegmentKAnonymity,
  assertResponsePayloadZeroPii,
  calculateAspectAverages,
  calculateAverageScore,
  calculateLikertDistribution,
  deterministicShuffleFeedback,
  evaluatePeriodWindowStatus,
  getEvaluationPredicate,
  roundScore,
  type ClassParticipationReport,
  type EvaluationAnswerSnapshot,
  type EvaluationAspect,
  type EvaluationAspectScore,
  type EvaluationPeriodItem,
  type EvaluationQuestionItem,
  type EvaluationQuestionScore,
  type EvaluationReportPayload,
  type StudentEvaluationTargetItem,
  type StudentEvaluationTargetsPayload,
  type TeacherEvaluationReportItem,
  type TeacherSegmentReport,
  type TeacherTrendPoint,
} from "@/lib/evaluations";

export function parseSubjectKelasList(raw?: string | null): string[] {
  if (!raw) return [];
  return Array.from(
    new Set(
      raw
        .split(",")
        .map((k) => k.trim())
        .filter(Boolean)
    )
  );
}

function parseStoredAnswersJson(raw: string): EvaluationAnswerSnapshot[] {
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const aspectSet = new Set<string>(EVALUATION_ASPECTS);
    return parsed
      .filter(
        (item): item is EvaluationAnswerSnapshot =>
          Boolean(item) &&
          typeof item === "object" &&
          typeof item.questionId === "string" &&
          typeof item.aspek === "string" &&
          aspectSet.has(item.aspek) &&
          typeof item.skor === "number" &&
          Number.isFinite(item.skor) &&
          item.skor >= 1 &&
          item.skor <= 5
      )
      .map((item) => ({
        questionId: item.questionId,
        aspek: item.aspek as EvaluationAspect,
        urutan: typeof item.urutan === "number" ? item.urutan : 0,
        skor: item.skor,
      }));
  } catch {
    return [];
  }
}

interface SchoolAssignmentPair {
  teacherId: string;
  mapel: string;
  kelas: string;
}

/**
 * Mengambil seluruh pasangan (teacherId, mapel, kelas) yang valid dari tabel subjects
 * dan teachers aktif, beserta jumlah siswa aktif per kelas.
 */
async function loadSchoolEvaluationTopology() {
  const [allTeachers, allSubjects, allStudents, allClasses] = await Promise.all([
    db.select().from(teachers).all(),
    db.select().from(subjects).all(),
    db.select().from(students).all(),
    db.select().from(classes).all(),
  ]);

  const activeTeacherIds = new Set(
    allTeachers.filter((t) => t.status === "aktif").map((t) => t.id)
  );
  const activeStudents = allStudents.filter((s) => s.status === "aktif");

  const activeStudentsPerClass = new Map<string, number>();
  for (const stu of activeStudents) {
    activeStudentsPerClass.set(
      stu.kelas,
      (activeStudentsPerClass.get(stu.kelas) || 0) + 1
    );
  }

  const assignments: SchoolAssignmentPair[] = [];
  const seenKey = new Set<string>();

  for (const subj of allSubjects) {
    if (!subj.teacherId || !activeTeacherIds.has(subj.teacherId)) continue;
    const mapel = subj.namaMapel.trim();
    if (!mapel || mapel === "Umum") continue;

    for (const kelas of parseSubjectKelasList(subj.kelasDiampu)) {
      const key = `${subj.teacherId}::${mapel}::${kelas}`;
      if (seenKey.has(key)) continue;
      seenKey.add(key);
      assignments.push({
        teacherId: subj.teacherId,
        mapel,
        kelas,
      });
    }
  }

  let totalTargetsPerPeriod = 0;
  const targetsPerClass = new Map<string, number>();
  const targetsPerTeacher = new Map<string, number>();
  const targetsPerTeacherSegment = new Map<string, number>();

  for (const a of assignments) {
    const classStudentCount = activeStudentsPerClass.get(a.kelas) || 0;
    totalTargetsPerPeriod += classStudentCount;
    targetsPerClass.set(
      a.kelas,
      (targetsPerClass.get(a.kelas) || 0) + classStudentCount
    );
    targetsPerTeacher.set(
      a.teacherId,
      (targetsPerTeacher.get(a.teacherId) || 0) + classStudentCount
    );
    const segKey = `${a.teacherId}::${a.mapel}::${a.kelas}`;
    targetsPerTeacherSegment.set(segKey, classStudentCount);
  }

  return {
    allTeachers,
    allSubjects,
    allStudents,
    activeStudents,
    allClasses,
    assignments,
    activeStudentsPerClass,
    totalTargetsPerPeriod,
    targetsPerClass,
    targetsPerTeacher,
    targetsPerTeacherSegment,
  };
}

/**
 * Mengambil seluruh periode evaluasi beserta status jadwal WIB dan statistik partisipasi.
 */
export async function listEvaluationPeriodsServer(): Promise<
  EvaluationPeriodItem[]
> {
  await ensureDefaultEvaluationQuestions();
  const todayWib = getTodayWIB();

  const [periodRows, responseRows, topology] = await Promise.all([
    db
      .select()
      .from(teacherEvaluationPeriods)
      .orderBy(
        desc(teacherEvaluationPeriods.isActive),
        desc(teacherEvaluationPeriods.tanggalMulai),
        desc(teacherEvaluationPeriods.createdAt)
      )
      .all(),
    db
      .select({
        evaluationPeriodId: teacherEvaluationResponses.evaluationPeriodId,
      })
      .from(teacherEvaluationResponses)
      .all(),
    loadSchoolEvaluationTopology(),
  ]);

  const responseCountByPeriod = new Map<string, number>();
  for (const r of responseRows) {
    responseCountByPeriod.set(
      r.evaluationPeriodId,
      (responseCountByPeriod.get(r.evaluationPeriodId) || 0) + 1
    );
  }

  return periodRows.map((p) => {
    const win = evaluatePeriodWindowStatus(p, todayWib);
    const totalResponses = responseCountByPeriod.get(p.id) || 0;
    const totalTargets = topology.totalTargetsPerPeriod;
    const participationRate =
      totalTargets > 0
        ? Math.min(100, roundScore((totalResponses / totalTargets) * 100))
        : 0;

    return {
      ...p,
      statusJadwal: win.statusJadwal,
      windowStatus: win.windowStatus,
      totalResponses,
      totalTargets,
      participationRate,
    };
  });
}

/**
 * Mengambil daftar bank pertanyaan evaluasi beserta tanda apakah pertanyaan
 * sudah pernah dipakai dalam respons historis (untuk guard hapus).
 */
export async function listEvaluationQuestionsServer(options?: {
  includeInactive?: boolean;
}): Promise<EvaluationQuestionItem[]> {
  await ensureDefaultEvaluationQuestions();
  const includeInactive = Boolean(options?.includeInactive);

  const [rows, allResponses] = await Promise.all([
    includeInactive
      ? db
          .select()
          .from(teacherEvaluationQuestions)
          .orderBy(
            asc(teacherEvaluationQuestions.urutan),
            asc(teacherEvaluationQuestions.createdAt)
          )
          .all()
      : db
          .select()
          .from(teacherEvaluationQuestions)
          .where(eq(teacherEvaluationQuestions.isActive, true))
          .orderBy(
            asc(teacherEvaluationQuestions.urutan),
            asc(teacherEvaluationQuestions.createdAt)
          )
          .all(),
    includeInactive
      ? db
          .select({ answersJson: teacherEvaluationResponses.answersJson })
          .from(teacherEvaluationResponses)
          .all()
      : Promise.resolve([]),
  ]);

  const usedQuestionIds = new Set<string>();
  if (includeInactive) {
    for (const r of allResponses) {
      for (const ans of parseStoredAnswersJson(r.answersJson)) {
        usedQuestionIds.add(ans.questionId);
      }
    }
  }

  return rows.map((q) => ({
    ...q,
    aspek: q.aspek as EvaluationAspect,
    usedInResponses: includeInactive ? usedQuestionIds.has(q.id) : undefined,
  }));
}

/**
 * Mengambil daftar guru dan mata pelajaran yang boleh dinilai oleh siswa login
 * berdasarkan kelas aktual siswa pada tabel subjects.
 */
export async function getStudentEvaluationTargets(
  userId: string
): Promise<StudentEvaluationTargetsPayload> {
  await ensureDefaultEvaluationQuestions();
  const todayWib = getTodayWIB();

  const [studentRow] = await db
    .select()
    .from(students)
    .where(eq(students.userId, userId))
    .limit(1);

  const [activePeriods, activeQuestions] = await Promise.all([
    db
      .select()
      .from(teacherEvaluationPeriods)
      .where(eq(teacherEvaluationPeriods.isActive, true))
      .orderBy(desc(teacherEvaluationPeriods.updatedAt))
      .limit(1)
      .all(),
    db
      .select()
      .from(teacherEvaluationQuestions)
      .where(eq(teacherEvaluationQuestions.isActive, true))
      .orderBy(
        asc(teacherEvaluationQuestions.urutan),
        asc(teacherEvaluationQuestions.createdAt)
      )
      .all(),
  ]);

  const activePeriod = activePeriods[0] || null;
  const win = evaluatePeriodWindowStatus(activePeriod, todayWib);

  if (!studentRow) {
    return {
      student: null,
      activePeriod: activePeriod
        ? {
            id: activePeriod.id,
            namaPeriode: activePeriod.namaPeriode,
            periodeAkademik: activePeriod.periodeAkademik,
            tanggalMulai: activePeriod.tanggalMulai,
            tanggalSelesai: activePeriod.tanggalSelesai,
            deskripsi: activePeriod.deskripsi,
            isActive: activePeriod.isActive,
          }
        : null,
      windowStatus: win.windowStatus,
      statusJadwal: win.statusJadwal,
      windowMessage: win.message,
      questions: activeQuestions.map((q) => ({
        ...q,
        aspek: q.aspek as EvaluationAspect,
      })),
      targets: [],
      summary: {
        totalTarget: 0,
        sudahDinilai: 0,
        belumDinilai: 0,
        persentaseSelesai: 0,
      },
    };
  }

  const [allSubjects, allTeachers, receiptRows] = await Promise.all([
    db.select().from(subjects).all(),
    db.select().from(teachers).where(eq(teachers.status, "aktif")).all(),
    activePeriod
      ? db
          .select()
          .from(teacherEvaluationReceipts)
          .where(
            and(
              eq(teacherEvaluationReceipts.evaluationPeriodId, activePeriod.id),
              eq(teacherEvaluationReceipts.studentId, studentRow.id)
            )
          )
          .all()
      : Promise.resolve([]),
  ]);

  const teacherById = new Map(allTeachers.map((t) => [t.id, t]));
  const receiptByKey = new Map(
    receiptRows.map((r) => [`${r.teacherId}::${r.mapel}`, r])
  );

  const targets: StudentEvaluationTargetItem[] = [];
  const seen = new Set<string>();

  for (const subj of allSubjects) {
    if (!subj.teacherId) continue;
    const teacher = teacherById.get(subj.teacherId);
    if (!teacher) continue;
    const mapel = subj.namaMapel.trim();
    if (!mapel || mapel === "Umum") continue;

    const assignedClasses = parseSubjectKelasList(subj.kelasDiampu);
    const teachesStudentClass = assignedClasses.some(
      (k) => k.toLowerCase() === studentRow.kelas.trim().toLowerCase()
    );
    if (!teachesStudentClass) continue;

    const key = `${teacher.id}::${mapel}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const receipt = receiptByKey.get(key);
    targets.push({
      teacherId: teacher.id,
      teacherName: teacher.namaLengkap,
      teacherNip: teacher.nip,
      teacherFoto: teacher.foto,
      mapel,
      kelas: studentRow.kelas,
      sudahDinilai: Boolean(receipt),
      submittedAt: receipt?.submittedAt ?? null,
    });
  }

  targets.sort(
    (a, b) =>
      Number(a.sudahDinilai) - Number(b.sudahDinilai) ||
      a.teacherName.localeCompare(b.teacherName, "id") ||
      a.mapel.localeCompare(b.mapel, "id")
  );

  const totalTarget = targets.length;
  const sudahDinilai = targets.filter((t) => t.sudahDinilai).length;
  const belumDinilai = totalTarget - sudahDinilai;
  const persentaseSelesai =
    totalTarget > 0 ? roundScore((sudahDinilai / totalTarget) * 100) : 0;

  return {
    student: {
      id: studentRow.id,
      nis: studentRow.nis,
      namaLengkap: studentRow.namaLengkap,
      kelas: studentRow.kelas,
      status: studentRow.status,
    },
    activePeriod: activePeriod
      ? {
          id: activePeriod.id,
          namaPeriode: activePeriod.namaPeriode,
          periodeAkademik: activePeriod.periodeAkademik,
          tanggalMulai: activePeriod.tanggalMulai,
          tanggalSelesai: activePeriod.tanggalSelesai,
          deskripsi: activePeriod.deskripsi,
          isActive: activePeriod.isActive,
        }
      : null,
    windowStatus: win.windowStatus,
    statusJadwal: win.statusJadwal,
    windowMessage: win.message,
    questions: activeQuestions.map((q) => ({
      ...q,
      aspek: q.aspek as EvaluationAspect,
    })),
    targets,
    summary: {
      totalTarget,
      sudahDinilai,
      belumDinilai,
      persentaseSelesai,
    },
  };
}

export class EvaluationBusinessError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

function isUniqueConstraintError(error: unknown): boolean {
  const msg =
    error instanceof Error
      ? `${error.message} ${String((error as { cause?: unknown }).cause ?? "")}`
      : String(error);
  return /UNIQUE constraint failed|SQLITE_CONSTRAINT_UNIQUE|eval_receipts_unique_idx/i.test(
    msg
  );
}

/**
 * Menyimpan evaluasi siswa secara anonim dengan pola Zero-Link Two-Table dalam 1 transaksi atomik.
 * PENTING: Sengaja TIDAK memanggil logActivity() dengan identitas siswa agar tidak ada korelasi audit trail.
 */
export async function submitAnonymousEvaluation(
  authCtx: RequestAuthContext,
  payload: {
    evaluationPeriodId: string;
    teacherId: string;
    mapel: string;
    answers: Array<{ questionId: string; skor: number }>;
    saranAnonim: string | null;
  }
): Promise<{
  teacherId: string;
  mapel: string;
  submittedAt: string;
}> {
  if (!authCtx.access.canSubmitEvaluations) {
    throw new EvaluationBusinessError(
      "Akses ditolak: hanya akun siswa yang dapat mengisi kuesioner evaluasi guru.",
      403
    );
  }

  await ensureDefaultEvaluationQuestions();
  const todayWib = getTodayWIB();

  // 1. Pastikan profil siswa aktif
  const [studentRow] = await db
    .select()
    .from(students)
    .where(eq(students.userId, authCtx.userId))
    .limit(1);

  if (!studentRow) {
    throw new EvaluationBusinessError(
      "Profil siswa tidak ditemukan pada sistem.",
      404
    );
  }
  if (studentRow.status !== "aktif") {
    throw new EvaluationBusinessError(
      "Akun siswa berstatus nonaktif tidak dapat mengirimkan evaluasi pengajaran.",
      403
    );
  }

  // 2. Pastikan periode aktif dan tanggal hari ini (WIB) berada dalam rentang pengisian
  const [periodRow] = await db
    .select()
    .from(teacherEvaluationPeriods)
    .where(eq(teacherEvaluationPeriods.id, payload.evaluationPeriodId))
    .limit(1);

  if (!periodRow) {
    throw new EvaluationBusinessError("Periode evaluasi tidak ditemukan.", 404);
  }
  const win = evaluatePeriodWindowStatus(periodRow, todayWib);
  if (win.windowStatus !== "OPEN") {
    throw new EvaluationBusinessError(win.message, 400);
  }

  // 3. Verifikasi ketat bahwa guru aktif tersebut benar-benar mengajar mapel di kelas siswa
  const [teacherRow] = await db
    .select()
    .from(teachers)
    .where(eq(teachers.id, payload.teacherId))
    .limit(1);

  if (!teacherRow || teacherRow.status !== "aktif") {
    throw new EvaluationBusinessError(
      "Guru tujuan tidak ditemukan atau sedang tidak aktif mengajar.",
      404
    );
  }

  const teacherSubjects = await db
    .select()
    .from(subjects)
    .where(eq(subjects.teacherId, teacherRow.id))
    .all();

  const normalizedRequestedMapel = payload.mapel.trim().toLowerCase();
  const matchedSubject = teacherSubjects.find((subj) => {
    if (subj.namaMapel.trim().toLowerCase() !== normalizedRequestedMapel) {
      return false;
    }
    return parseSubjectKelasList(subj.kelasDiampu).some(
      (k) => k.toLowerCase() === studentRow.kelas.trim().toLowerCase()
    );
  });

  if (!matchedSubject) {
    throw new EvaluationBusinessError(
      "Akses ditolak: Anda hanya dapat mengevaluasi guru mata pelajaran yang mengajar di kelas Anda.",
      403
    );
  }

  const canonicalMapel = matchedSubject.namaMapel.trim();

  // 4. Validasi kelengkapan seluruh pertanyaan aktif
  const activeQuestions = await db
    .select()
    .from(teacherEvaluationQuestions)
    .where(eq(teacherEvaluationQuestions.isActive, true))
    .orderBy(asc(teacherEvaluationQuestions.urutan))
    .all();

  if (activeQuestions.length === 0) {
    throw new EvaluationBusinessError(
      "Bank pertanyaan evaluasi belum tersedia. Hubungi administrator.",
      400
    );
  }

  const questionById = new Map(activeQuestions.map((q) => [q.id, q]));
  const seenQuestionIds = new Set<string>();
  const answerSnapshots: EvaluationAnswerSnapshot[] = [];

  for (const ans of payload.answers) {
    const q = questionById.get(ans.questionId);
    if (!q) {
      throw new EvaluationBusinessError(
        "Terdapat pertanyaan yang tidak valid atau sudah tidak aktif.",
        400
      );
    }
    if (seenQuestionIds.has(q.id)) {
      throw new EvaluationBusinessError(
        "Terdapat jawaban ganda untuk pertanyaan yang sama.",
        400
      );
    }
    seenQuestionIds.add(q.id);
    answerSnapshots.push({
      questionId: q.id,
      aspek: q.aspek as EvaluationAspect,
      urutan: q.urutan,
      skor: ans.skor,
    });
  }

  if (seenQuestionIds.size !== activeQuestions.length) {
    throw new EvaluationBusinessError(
      `Seluruh ${activeQuestions.length} pertanyaan wajib dijawab sebelum mengirimkan evaluasi.`,
      400
    );
  }

  answerSnapshots.sort((a, b) => a.urutan - b.urutan);
  const rataRataSkor = calculateAverageScore(
    answerSnapshots.map((a) => a.skor)
  );

  // Bangun objek respons Zero-Link dan jalankan guard invarian Zero-PII
  const anonymousResponsePayload = {
    evaluationPeriodId: periodRow.id,
    teacherId: teacherRow.id,
    mapel: canonicalMapel,
    kelas: studentRow.kelas,
    answersJson: JSON.stringify(answerSnapshots),
    rataRataSkor,
    saranAnonim: payload.saranAnonim,
    createdAt: todayWib, // Hanya tanggal WIB (tanpa jam/detik/ms untuk anti-timing correlation)
  };
  assertResponsePayloadZeroPii(anonymousResponsePayload);

  try {
    await db.transaction(async (tx) => {
      // Cek awal di dalam transaksi + dilindungi UNIQUE INDEX
      const existingReceipt = await tx
        .select({ id: teacherEvaluationReceipts.id })
        .from(teacherEvaluationReceipts)
        .where(
          and(
            eq(teacherEvaluationReceipts.evaluationPeriodId, periodRow.id),
            eq(teacherEvaluationReceipts.studentId, studentRow.id),
            eq(teacherEvaluationReceipts.teacherId, teacherRow.id),
            eq(teacherEvaluationReceipts.mapel, canonicalMapel)
          )
        )
        .limit(1)
        .all();

      if (existingReceipt.length > 0) {
        throw new EvaluationBusinessError(
          "Anda sudah mengirimkan evaluasi untuk guru dan mata pelajaran ini pada periode ini.",
          409
        );
      }

      // Tabel 1: Tanda terima (tanpa skor, tanpa saran, tanpa responseId)
      await tx.insert(teacherEvaluationReceipts).values({
        evaluationPeriodId: periodRow.id,
        studentId: studentRow.id,
        teacherId: teacherRow.id,
        mapel: canonicalMapel,
        submittedAt: todayWib,
      });

      // Tabel 2: Respons murni anonim (tanpa studentId, userId, receiptId, IP)
      await tx
        .insert(teacherEvaluationResponses)
        .values(anonymousResponsePayload);
    });
  } catch (err) {
    if (err instanceof EvaluationBusinessError) throw err;
    if (isUniqueConstraintError(err)) {
      throw new EvaluationBusinessError(
        "Anda sudah mengirimkan evaluasi untuk guru dan mata pelajaran ini pada periode ini.",
        409
      );
    }
    throw err;
  }

  return {
    teacherId: teacherRow.id,
    mapel: canonicalMapel,
    submittedAt: todayWib,
  };
}

/**
 * Menyusun objek laporan untuk 1 guru pada 1 periode dengan penegakan K-Anonymity >= 3
 * di level guru dan di level segmen (mapel, kelas) beserta anti-differencing guard.
 */
function buildTeacherReportItem(params: {
  periodId: string;
  teacher: typeof teachers.$inferSelect;
  assignments: SchoolAssignmentPair[];
  responses: Array<typeof teacherEvaluationResponses.$inferSelect>;
  questionsById: Map<string, typeof teacherEvaluationQuestions.$inferSelect>;
  activeStudentsPerClass: Map<string, number>;
  targetEvaluasi: number;
}): TeacherEvaluationReportItem {
  const {
    periodId,
    teacher,
    assignments,
    responses,
    questionsById,
    activeStudentsPerClass,
    targetEvaluasi,
  } = params;

  const teacherAssignments = assignments.filter(
    (a) => a.teacherId === teacher.id
  );
  const mapelSet = new Set<string>();
  const kelasSet = new Set<string>();

  for (const a of teacherAssignments) {
    mapelSet.add(a.mapel);
    kelasSet.add(a.kelas);
  }
  for (const r of responses) {
    mapelSet.add(r.mapel);
    kelasSet.add(r.kelas);
  }

  const mapelList = Array.from(mapelSet).sort((a, b) =>
    a.localeCompare(b, "id")
  );
  const kelasList = Array.from(kelasSet).sort((a, b) =>
    a.localeCompare(b, "id", { numeric: true })
  );

  const totalResponden = responses.length;
  const persentasePartisipasi =
    targetEvaluasi > 0
      ? Math.min(100, roundScore((totalResponden / targetEvaluasi) * 100))
      : 0;
  const isAnonymityProtected = totalResponden < MIN_ANONYMITY_RESPONDENTS;

  // Bangun segmen (mapel, kelas)
  const segmentMap = new Map<
    string,
    {
      mapel: string;
      kelas: string;
      responses: Array<typeof teacherEvaluationResponses.$inferSelect>;
    }
  >();

  for (const a of teacherAssignments) {
    const key = `${a.mapel}::${a.kelas}`;
    if (!segmentMap.has(key)) {
      segmentMap.set(key, { mapel: a.mapel, kelas: a.kelas, responses: [] });
    }
  }
  for (const r of responses) {
    const key = `${r.mapel}::${r.kelas}`;
    if (!segmentMap.has(key)) {
      segmentMap.set(key, { mapel: r.mapel, kelas: r.kelas, responses: [] });
    }
    segmentMap.get(key)!.responses.push(r);
  }

  const rawSegments: TeacherSegmentReport[] = Array.from(segmentMap.values())
    .sort(
      (a, b) =>
        a.mapel.localeCompare(b.mapel, "id") ||
        a.kelas.localeCompare(b.kelas, "id", { numeric: true })
    )
    .map((entry) => {
      const segAnswers = entry.responses.flatMap((r) =>
        parseStoredAnswersJson(r.answersJson)
      );
      const segResponden = entry.responses.length;
      const targetSiswa = activeStudentsPerClass.get(entry.kelas) || 0;
      const segPartisipasi =
        targetSiswa > 0
          ? Math.min(100, roundScore((segResponden / targetSiswa) * 100))
          : 0;
      const segAvg =
        segResponden > 0
          ? calculateAverageScore(entry.responses.map((r) => r.rataRataSkor))
          : null;

      return {
        mapel: entry.mapel,
        kelas: entry.kelas,
        totalResponden: segResponden,
        targetSiswa,
        persentasePartisipasi: segPartisipasi,
        isProtected: false,
        suppressionReason: null,
        rataRataSkor: segAvg,
        predikat: getEvaluationPredicate(segAvg),
        aspectScores:
          segAnswers.length > 0 ? calculateAspectAverages(segAnswers) : null,
      };
    });

  // Bila level guru sendiri masih terkunci (< 3 responden), kunci seluruh segmen & skor
  if (isAnonymityProtected) {
    const lockedSegments: TeacherSegmentReport[] = rawSegments.map((seg) => ({
      ...seg,
      isProtected: true,
      suppressionReason: "KURANG_DARI_BATAS",
      rataRataSkor: null,
      predikat: null,
      aspectScores: null,
    }));

    return {
      teacherId: teacher.id,
      teacherName: teacher.namaLengkap,
      teacherNip: teacher.nip,
      teacherFoto: teacher.foto,
      teacherStatus: teacher.status,
      mapelList,
      kelasList,
      totalResponden,
      targetEvaluasi,
      persentasePartisipasi,
      isAnonymityProtected: true,
      minimalResponden: MIN_ANONYMITY_RESPONDENTS,
      rataRataSkor: null,
      predikat: null,
      aspectScores: null,
      likertDistribution: null,
      questionScores: null,
      segments: lockedSegments,
      saranAnonim: [],
    };
  }

  // Level guru memenuhi >= 3 responden: hitung agregat penuh + terapkan K-Anonymity & Anti-Differencing pada segmen
  const allAnswers = responses.flatMap((r) =>
    parseStoredAnswersJson(r.answersJson)
  );
  const rataRataSkor = calculateAverageScore(
    responses.map((r) => r.rataRataSkor)
  );
  const aspectScores = calculateAspectAverages(allAnswers);
  const likertDistribution = calculateLikertDistribution(allAnswers);

  // Rincian skor per pertanyaan
  const questionBuckets = new Map<
    string,
    {
      questionId: string;
      urutan: number;
      aspek: EvaluationAspect;
      pertanyaan: string;
      scores: number[];
    }
  >();

  for (const ans of allAnswers) {
    const qMeta = questionsById.get(ans.questionId);
    if (!questionBuckets.has(ans.questionId)) {
      questionBuckets.set(ans.questionId, {
        questionId: ans.questionId,
        urutan: qMeta?.urutan ?? ans.urutan ?? 999,
        aspek: (qMeta?.aspek as EvaluationAspect) || ans.aspek,
        pertanyaan:
          qMeta?.pertanyaan || "Pertanyaan evaluasi periode sebelumnya",
        scores: [],
      });
    }
    questionBuckets.get(ans.questionId)!.scores.push(ans.skor);
  }

  const questionScores: EvaluationQuestionScore[] = Array.from(
    questionBuckets.values()
  )
    .sort((a, b) => a.urutan - b.urutan)
    .map((q) => ({
      questionId: q.questionId,
      urutan: q.urutan,
      aspek: q.aspek,
      pertanyaan: q.pertanyaan,
      rataRata: q.scores.length > 0 ? calculateAverageScore(q.scores) : null,
      jumlahJawaban: q.scores.length,
    }));

  const protectedSegments = applySegmentKAnonymity(
    rawSegments,
    MIN_ANONYMITY_RESPONDENTS
  );

  // Saran anonim diacak deterministik, tanpa identitas siswa, tanpa kelas, tanpa tanggal
  const saranAnonim = deterministicShuffleFeedback(
    responses
      .filter((r) => Boolean(r.saranAnonim && r.saranAnonim.trim().length > 0))
      .map((r) => ({ id: r.id, text: r.saranAnonim!.trim() })),
    `${periodId}::${teacher.id}`
  );

  return {
    teacherId: teacher.id,
    teacherName: teacher.namaLengkap,
    teacherNip: teacher.nip,
    teacherFoto: teacher.foto,
    teacherStatus: teacher.status,
    mapelList,
    kelasList,
    totalResponden,
    targetEvaluasi,
    persentasePartisipasi,
    isAnonymityProtected: false,
    minimalResponden: MIN_ANONYMITY_RESPONDENTS,
    rataRataSkor,
    predikat: getEvaluationPredicate(rataRataSkor),
    aspectScores,
    likertDistribution,
    questionScores,
    segments: protectedSegments,
    saranAnonim,
  };
}

/**
 * Menghasilkan laporan Evaluasi Guru sesuai peran:
 * - ADMIN / SUPERADMIN / KEPALA_SEKOLAH: scope "school" (seluruh guru, grafik, partisipasi kelas)
 * - Kategori GURU: scope "self" (terkunci paksa pada teacherId pemilik sesi + tren lintas periode)
 */
export async function getEvaluationReportServer(
  authCtx: RequestAuthContext,
  filters?: {
    periodId?: string | null;
    teacherId?: string | null;
    search?: string | null;
  }
): Promise<EvaluationReportPayload> {
  const canViewAll = authCtx.access.canViewEvaluationManagement;
  const canViewOwn = authCtx.access.canViewOwnEvaluations;

  if (!canViewAll && !canViewOwn) {
    throw new EvaluationBusinessError(
      "Akses ditolak: Anda tidak memiliki hak akses ke laporan Evaluasi Guru.",
      403
    );
  }

  await ensureDefaultEvaluationQuestions();

  const [periods, allQuestions, topology] = await Promise.all([
    listEvaluationPeriodsServer(),
    db.select().from(teacherEvaluationQuestions).all(),
    loadSchoolEvaluationTopology(),
  ]);

  const questionsById = new Map(allQuestions.map((q) => [q.id, q]));

  // Tentukan periode terpilih: query periodId -> periode aktif -> periode terbaru
  const selectedPeriod =
    (filters?.periodId
      ? periods.find((p) => p.id === filters.periodId)
      : null) ||
    periods.find((p) => p.isActive) ||
    periods[0] ||
    null;

  // Mode GURU (Self-Only): paksa teacherId berasal dari sesi login
  if (!canViewAll) {
    const ownTeacher = topology.allTeachers.find(
      (t) => t.userId === authCtx.userId
    );

    if (
      filters?.teacherId &&
      ownTeacher &&
      filters.teacherId !== ownTeacher.id
    ) {
      throw new EvaluationBusinessError(
        "Akses ditolak: guru hanya dapat melihat hasil evaluasi milik dirinya sendiri.",
        403
      );
    }

    if (!ownTeacher || !selectedPeriod) {
      return {
        scope: "self",
        selectedPeriod,
        periods,
        kpi: {
          rataRataSekolah: null,
          predikatSekolah: null,
          totalRespons: 0,
          totalTarget: ownTeacher
            ? topology.targetsPerTeacher.get(ownTeacher.id) || 0
            : 0,
          tingkatPartisipasi: 0,
          guruTerbuka: 0,
          totalGuruAktif: ownTeacher ? 1 : 0,
        },
        schoolAspectScores: EVALUATION_ASPECTS.map((aspek) => ({
          aspek,
          rataRata: null,
          jumlahJawaban: 0,
        })),
        teachers: [],
        classParticipation: [],
        selfTeacher: null,
        selfTrend: [],
      };
    }

    const ownAllResponses = await db
      .select()
      .from(teacherEvaluationResponses)
      .where(eq(teacherEvaluationResponses.teacherId, ownTeacher.id))
      .all();

    const selectedResponses = ownAllResponses.filter(
      (r) => r.evaluationPeriodId === selectedPeriod.id
    );

    const selfTeacher = buildTeacherReportItem({
      periodId: selectedPeriod.id,
      teacher: ownTeacher,
      assignments: topology.assignments,
      responses: selectedResponses,
      questionsById,
      activeStudentsPerClass: topology.activeStudentsPerClass,
      targetEvaluasi: topology.targetsPerTeacher.get(ownTeacher.id) || 0,
    });

    // Tren lintas periode (diurutkan kronologis dari lama ke baru)
    const responsesByPeriod = new Map<
      string,
      Array<typeof teacherEvaluationResponses.$inferSelect>
    >();
    for (const r of ownAllResponses) {
      const list = responsesByPeriod.get(r.evaluationPeriodId) || [];
      list.push(r);
      responsesByPeriod.set(r.evaluationPeriodId, list);
    }

    const selfTrend: TeacherTrendPoint[] = [...periods]
      .sort((a, b) => a.tanggalMulai.localeCompare(b.tanggalMulai))
      .map((p) => {
        const pResp = responsesByPeriod.get(p.id) || [];
        const protectedFlag = pResp.length < MIN_ANONYMITY_RESPONDENTS;
        return {
          periodId: p.id,
          namaPeriode: p.namaPeriode,
          periodeAkademik: p.periodeAkademik,
          tanggalMulai: p.tanggalMulai,
          totalResponden: pResp.length,
          isAnonymityProtected: protectedFlag,
          rataRataSkor: protectedFlag
            ? null
            : calculateAverageScore(pResp.map((r) => r.rataRataSkor)),
        };
      });

    return {
      scope: "self",
      selectedPeriod,
      periods,
      kpi: {
        rataRataSekolah: selfTeacher.rataRataSkor,
        predikatSekolah: selfTeacher.predikat,
        totalRespons: selfTeacher.totalResponden,
        totalTarget: selfTeacher.targetEvaluasi,
        tingkatPartisipasi: selfTeacher.persentasePartisipasi,
        guruTerbuka: selfTeacher.isAnonymityProtected ? 0 : 1,
        totalGuruAktif: 1,
      },
      schoolAspectScores:
        selfTeacher.aspectScores ||
        EVALUATION_ASPECTS.map((aspek) => ({
          aspek,
          rataRata: null,
          jumlahJawaban: 0,
        })),
      teachers: [selfTeacher],
      classParticipation: [],
      selfTeacher,
      selfTrend,
    };
  }

  // Mode ADMIN / KEPALA SEKOLAH (School Scope)
  if (!selectedPeriod) {
    return {
      scope: "school",
      selectedPeriod: null,
      periods,
      kpi: {
        rataRataSekolah: null,
        predikatSekolah: null,
        totalRespons: 0,
        totalTarget: topology.totalTargetsPerPeriod,
        tingkatPartisipasi: 0,
        guruTerbuka: 0,
        totalGuruAktif: topology.allTeachers.filter((t) => t.status === "aktif")
          .length,
      },
      schoolAspectScores: EVALUATION_ASPECTS.map((aspek) => ({
        aspek,
        rataRata: null,
        jumlahJawaban: 0,
      })),
      teachers: [],
      classParticipation: [],
      selfTeacher: null,
      selfTrend: [],
    };
  }

  const periodResponses = await db
    .select()
    .from(teacherEvaluationResponses)
    .where(eq(teacherEvaluationResponses.evaluationPeriodId, selectedPeriod.id))
    .all();

  const responsesByTeacher = new Map<
    string,
    Array<typeof teacherEvaluationResponses.$inferSelect>
  >();
  const responsesByClass = new Map<string, number>();

  for (const r of periodResponses) {
    const list = responsesByTeacher.get(r.teacherId) || [];
    list.push(r);
    responsesByTeacher.set(r.teacherId, list);
    responsesByClass.set(r.kelas, (responsesByClass.get(r.kelas) || 0) + 1);
  }

  // Tampilkan semua guru aktif (atau guru nonaktif yang punya respons historis pada periode terpilih)
  const relevantTeachers = topology.allTeachers.filter(
    (t) =>
      t.status === "aktif" ||
      (responsesByTeacher.get(t.id)?.length || 0) > 0
  );

  let teacherReports = relevantTeachers.map((teacher) =>
    buildTeacherReportItem({
      periodId: selectedPeriod.id,
      teacher,
      assignments: topology.assignments,
      responses: responsesByTeacher.get(teacher.id) || [],
      questionsById,
      activeStudentsPerClass: topology.activeStudentsPerClass,
      targetEvaluasi: topology.targetsPerTeacher.get(teacher.id) || 0,
    })
  );

  teacherReports.sort((a, b) => {
    if (a.isAnonymityProtected !== b.isAnonymityProtected) {
      return a.isAnonymityProtected ? 1 : -1;
    }
    if ((b.rataRataSkor ?? -1) !== (a.rataRataSkor ?? -1)) {
      return (b.rataRataSkor ?? -1) - (a.rataRataSkor ?? -1);
    }
    return a.teacherName.localeCompare(b.teacherName, "id");
  });

  // Hitung KPI sekolah hanya dari guru yang memenuhi K-Anonymity (>= 3 responden) agar tidak bocor nilai guru < 3
  const openTeachers = teacherReports.filter(
    (t) => !t.isAnonymityProtected && t.rataRataSkor !== null
  );
  const openTeacherIds = new Set(openTeachers.map((t) => t.teacherId));
  const openResponses = periodResponses.filter((r) =>
    openTeacherIds.has(r.teacherId)
  );

  const rataRataSekolah =
    openResponses.length > 0
      ? calculateAverageScore(openResponses.map((r) => r.rataRataSkor))
      : null;

  const schoolAspectScores: EvaluationAspectScore[] =
    openResponses.length > 0
      ? calculateAspectAverages(
          openResponses.flatMap((r) => parseStoredAnswersJson(r.answersJson))
        )
      : EVALUATION_ASPECTS.map((aspek) => ({
          aspek,
          rataRata: null,
          jumlahJawaban: 0,
        }));

  // Partisipasi per kelas
  const classNamesSet = new Set<string>([
    ...topology.allClasses.map((c) => c.namaKelas),
    ...Array.from(topology.activeStudentsPerClass.keys()),
    ...Array.from(responsesByClass.keys()),
  ]);

  const classParticipation: ClassParticipationReport[] = Array.from(
    classNamesSet
  )
    .sort((a, b) => a.localeCompare(b, "id", { numeric: true }))
    .map((kelas) => {
      const jumlahSiswaAktif = topology.activeStudentsPerClass.get(kelas) || 0;
      const totalTargetEvaluasi = topology.targetsPerClass.get(kelas) || 0;
      const totalSelesai = responsesByClass.get(kelas) || 0;
      const persentasePartisipasi =
        totalTargetEvaluasi > 0
          ? Math.min(
              100,
              roundScore((totalSelesai / totalTargetEvaluasi) * 100)
            )
          : 0;
      return {
        kelas,
        jumlahSiswaAktif,
        totalTargetEvaluasi,
        totalSelesai,
        persentasePartisipasi,
      };
    });

  // Terapkan filter opsional teacherId / search setelah KPI sekolah dihitung
  if (filters?.teacherId) {
    teacherReports = teacherReports.filter(
      (t) => t.teacherId === filters.teacherId
    );
  }
  if (filters?.search && filters.search.trim()) {
    const q = filters.search.trim().toLowerCase();
    teacherReports = teacherReports.filter(
      (t) =>
        t.teacherName.toLowerCase().includes(q) ||
        t.teacherNip.toLowerCase().includes(q) ||
        t.mapelList.some((m) => m.toLowerCase().includes(q))
    );
  }

  const totalTarget = topology.totalTargetsPerPeriod;
  const totalRespons = periodResponses.length;
  const tingkatPartisipasi =
    totalTarget > 0
      ? Math.min(100, roundScore((totalRespons / totalTarget) * 100))
      : 0;

  return {
    scope: "school",
    selectedPeriod,
    periods,
    kpi: {
      rataRataSekolah,
      predikatSekolah: getEvaluationPredicate(rataRataSekolah),
      totalRespons,
      totalTarget,
      tingkatPartisipasi,
      guruTerbuka: openTeachers.length,
      totalGuruAktif: topology.allTeachers.filter((t) => t.status === "aktif")
        .length,
    },
    schoolAspectScores,
    teachers: teacherReports,
    classParticipation,
    selfTeacher: null,
    selfTrend: [],
  };
}

/**
 * Helper khusus untuk cadangan /api/system/export-all: mengembalikan ringkasan agregat
 * seluruh periode yang mematuhi K-Anonymity >= 3 tanpa pernah mengekspor data mentah receipts.
 */
export async function getAnonymizedBackupSummaryServer(): Promise<{
  periods: EvaluationPeriodItem[];
  teacherSummaries: Array<{
    periode: string;
    periodeAkademik: string;
    nip: string;
    namaGuru: string;
    mapel: string;
    responden: number;
    statusPrivasi: string;
    rataRataSkor: number | string;
    predikat: string;
  }>;
}> {
  await ensureEvaluationTables();
  const [periods, allResponses, topology] = await Promise.all([
    listEvaluationPeriodsServer(),
    db.select().from(teacherEvaluationResponses).all(),
    loadSchoolEvaluationTopology(),
  ]);

  const teacherById = new Map(topology.allTeachers.map((t) => [t.id, t]));
  const periodById = new Map(periods.map((p) => [p.id, p]));

  const grouped = new Map<
    string,
    Array<typeof teacherEvaluationResponses.$inferSelect>
  >();
  for (const r of allResponses) {
    const key = `${r.evaluationPeriodId}::${r.teacherId}`;
    const list = grouped.get(key) || [];
    list.push(r);
    grouped.set(key, list);
  }

  const teacherSummaries: Array<{
    periode: string;
    periodeAkademik: string;
    nip: string;
    namaGuru: string;
    mapel: string;
    responden: number;
    statusPrivasi: string;
    rataRataSkor: number | string;
    predikat: string;
  }> = [];

  for (const [key, rows] of grouped.entries()) {
    const [periodId, teacherId] = key.split("::");
    const p = periodById.get(periodId);
    const t = teacherById.get(teacherId);
    if (!p || !t) continue;

    const mapels = Array.from(new Set(rows.map((r) => r.mapel))).sort((a, b) =>
      a.localeCompare(b, "id")
    );
    const isProtected = rows.length < MIN_ANONYMITY_RESPONDENTS;
    const avg = isProtected
      ? null
      : calculateAverageScore(rows.map((r) => r.rataRataSkor));

    teacherSummaries.push({
      periode: p.namaPeriode,
      periodeAkademik: p.periodeAkademik,
      nip: t.nip,
      namaGuru: t.namaLengkap,
      mapel: mapels.join(", "),
      responden: rows.length,
      statusPrivasi: isProtected
        ? `Terkunci (Kurang dari ${MIN_ANONYMITY_RESPONDENTS} Responden)`
        : "Terbuka",
      rataRataSkor: isProtected ? "Terkunci" : (avg ?? "-"),
      predikat: isProtected ? "Terkunci" : (getEvaluationPredicate(avg) ?? "-"),
    });
  }

  teacherSummaries.sort(
    (a, b) =>
      b.periode.localeCompare(a.periode, "id") ||
      a.namaGuru.localeCompare(b.namaGuru, "id")
  );

  return { periods, teacherSummaries };
}
