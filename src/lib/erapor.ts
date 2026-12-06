import { db } from "@/db";
import {
  students,
  classes,
  subjects,
  teachers,
  spkCriteria,
  spkScores,
  attendance,
  academicYears,
  curriculumTargets,
  studentReportNotes,
} from "@/db/schema";
import { eq, and, inArray } from "drizzle-orm";
import { DEFAULT_PERIODE } from "@/lib/utils";
import {
  DEFAULT_KKM_FALLBACK,
  DEFAULT_KKM_KEY,
  PREDICATE_CONFIG_KEY,
  DEFAULT_PREDICATE_THRESHOLDS,
  computeKetuntasanStatus,
  evaluatePredicateTier,
  parseEkskulList,
  parsePredicateThresholds,
  type EraporEkskulItem,
  type PredicateThresholds,
} from "@/lib/erapor-utils";
import { SCHOOL_IDENTITY } from "@/lib/school-letterhead";
import { mergeModuleAndLegacyEkskul } from "@/lib/extracurricular";
import { getApprovedStudentEkskulMapForPeriod } from "@/lib/extracurricular-server";

export const DEFAULT_KKM = DEFAULT_KKM_FALLBACK;

function findAcademicCriteriaId(
  criteriaList: Array<{ id: string; tipe: string; namaKriteria: string }>
): string | null {
  const found = criteriaList.find(
    (c) =>
      c.tipe === "Manual" && c.namaKriteria.toLowerCase().includes("akademik")
  );
  return found?.id ?? null;
}

function extractValidScore(scoreRow: {
  details?: string | null;
  nilai?: number | null;
}): { finalScore: number | null; komponen: Record<string, number> } {
  if (scoreRow.details) {
    try {
      const det = JSON.parse(scoreRow.details);
      if (det && typeof det === "object") {
        const cleanKomponen: Record<string, number> = {};
        const vals: number[] = [];
        for (const [k, rawVal] of Object.entries(det as Record<string, unknown>)) {
          if (rawVal === "" || rawVal === null || rawVal === undefined) continue;
          const num = Number(rawVal);
          if (Number.isFinite(num)) {
            cleanKomponen[k] = num;
            vals.push(num);
          }
        }
        if (vals.length > 0) {
          const sum = vals.reduce((a, b) => a + b, 0);
          return {
            finalScore: Number((sum / vals.length).toFixed(2)),
            komponen: cleanKomponen,
          };
        }
        return { finalScore: null, komponen: {} };
      }
    } catch {
      // fallback ke kolom nilai numerik
    }
  }
  if (
    scoreRow.nilai !== null &&
    scoreRow.nilai !== undefined &&
    Number.isFinite(Number(scoreRow.nilai))
  ) {
    return { finalScore: Number(Number(scoreRow.nilai).toFixed(2)), komponen: {} };
  }
  return { finalScore: null, komponen: {} };
}

function buildAcademicScoreMap<
  T extends {
    criteriaId?: string | null;
    mapel?: string | null;
    details?: string | null;
    nilai?: number | null;
  }
>(scoresRows: T[], academicCriteriaId: string | null): Map<string, T> {
  const scoreByMapel = new Map<string, T>();
  for (const sc of scoresRows) {
    if (!sc.mapel || sc.mapel === "Umum") continue;
    if (academicCriteriaId && sc.criteriaId !== academicCriteriaId) continue;

    const key = sc.mapel.trim().toLowerCase();
    const existing = scoreByMapel.get(key);
    const isAcademicHeuristic =
      Boolean(sc.details) &&
      (sc.details!.includes("Tugas") ||
        sc.details!.includes("UTS") ||
        sc.details!.includes("UAS") ||
        sc.details!.includes("Praktek"));

    if (!existing || isAcademicHeuristic) {
      scoreByMapel.set(key, sc);
    }
  }
  return scoreByMapel;
}

const ATTENDANCE_DAY_PRIORITY: Record<string, number> = {
  Alfa: 4,
  Sakit: 3,
  Izin: 2,
  Hadir: 1,
};

/**
 * Menghitung rekap kehadiran per HARI (tanggal unik) hanya dari presensi mapel
 * (mengecualikan presensi gerbang "Umum" agar selaras dengan SPK, Rekap, dan Portal Siswa).
 */
function summarizeAttendanceDays(
  attendanceRows: Array<{
    tanggal?: string | null;
    mapel?: string | null;
    status?: string | null;
  }>
): {
  sakit: number;
  izin: number;
  alfa: number;
  hadir: number;
  total: number;
  persentase: number;
} {
  const statusByDate = new Map<string, string>();
  let fallbackCounter = 0;

  for (const att of attendanceRows) {
    if (!att.mapel || att.mapel === "Umum" || !att.status) continue;
    const dateKey = att.tanggal?.trim() || `__row_${fallbackCounter++}`;
    const prev = statusByDate.get(dateKey);
    const prevPrio = prev ? (ATTENDANCE_DAY_PRIORITY[prev] ?? 0) : 0;
    const nextPrio = ATTENDANCE_DAY_PRIORITY[att.status] ?? 0;
    if (!prev || nextPrio > prevPrio) {
      statusByDate.set(dateKey, att.status);
    }
  }

  let sakit = 0;
  let izin = 0;
  let alfa = 0;
  let hadir = 0;

  statusByDate.forEach((st) => {
    if (st === "Sakit") sakit++;
    else if (st === "Izin") izin++;
    else if (st === "Alfa") alfa++;
    else if (st === "Hadir") hadir++;
  });

  const total = sakit + izin + alfa + hadir;
  const persentase =
    total > 0 ? Number(((hadir / total) * 100).toFixed(1)) : 0;

  return { sakit, izin, alfa, hadir, total, persentase };
}

export interface SubjectReportItem {
  mapel: string;
  guruPengampu: string;
  kkm: number;
  nilaiAkhir: number | null;
  predikat: "A" | "B" | "C" | "D" | "-";
  statusKetuntasan: "Tuntas" | "Belum Tuntas" | "Belum Dinilai";
  deskripsi: string;
  komponen: Record<string, number>;
}

export interface StudentReportCardData {
  student: {
    id: string;
    nis: string;
    namaLengkap: string;
    kelas: string;
    angkatan: string;
    jenisKelamin: "L" | "P";
  };
  periode: string;
  periodeDisplay: string;
  defaultKkm: number;
  predicateThresholds?: PredicateThresholds;
  waliKelas: {
    nama: string;
    nip: string;
  };
  kepalaSekolah: {
    nama: string;
    nip: string;
  };
  sekolah: {
    nama: string;
    npsn: string;
    alamat: string;
    telepon: string;
    email: string;
  };
  subjects: SubjectReportItem[];
  rekapNilai: {
    totalNilai: number;
    rataRata: number;
    jumlahMapel: number;
    jumlahTuntas: number;
    jumlahBelumTuntas: number;
    predikatUmum: string;
  };
  presensi: {
    sakit: number;
    izin: number;
    alfa: number;
    hadir: number;
    total: number;
    persentase: number;
  };
  ekskul: EraporEkskulItem;
  ekskulList: EraporEkskulItem[];
  catatanWaliKelas: string;
  statusRapor: "Draf" | "Disahkan" | "Diterbitkan";
  updatedAt: string;
}

export interface ClassReportSummaryItem {
  studentId: string;
  nis: string;
  namaLengkap: string;
  kelas?: string;
  jenisKelamin: "L" | "P";
  rataRata: number | null;
  totalNilai: number;
  jumlahMapelTerisi: number;
  totalMapel: number;
  statusKetuntasan: "Semua Tuntas" | "Perlu Perbaikan" | "Belum Lengkap";
  statusRapor: "Draf" | "Disahkan" | "Diterbitkan";
  hasCatatan: boolean;
  presensi: {
    sakit: number;
    izin: number;
    alfa: number;
    hadir: number;
  };
}

/**
 * Membaca standar batas predikat A, B, C, D dari daftar baris curriculum_targets
 * tanpa query tambahan ke database.
 */
function extractPredicateThresholds(
  curriculumRows: Array<{ mapel: string; capaianKompetensi?: string | null }>
): PredicateThresholds {
  const row = curriculumRows.find((c) => c.mapel === PREDICATE_CONFIG_KEY);
  return parsePredicateThresholds(row?.capaianKompetensi);
}

/**
 * Menghitung Predikat, Status, dan Narasi Capaian Pembelajaran Otomatis
 * Berbasis KKM, Batas Nilai Predikat Sekolah, dan Nilai Akhir (Bagi Rata).
 */
export function getPredikatAndDeskripsi(
  nilai: number | null,
  mapel: string,
  kkm: number = DEFAULT_KKM,
  materiTemplate?: string | null,
  thresholds: PredicateThresholds = DEFAULT_PREDICATE_THRESHOLDS
): {
  predikat: "A" | "B" | "C" | "D" | "-";
  statusKetuntasan: "Tuntas" | "Belum Tuntas" | "Belum Dinilai";
  deskripsi: string;
  kategori: string;
} {
  if (nilai === null || !Number.isFinite(nilai)) {
    return {
      predikat: "-",
      statusKetuntasan: "Belum Dinilai",
      deskripsi: `Penilaian mata pelajaran ${mapel} belum tuntas diinput oleh guru pengampu.`,
      kategori: "Belum Dinilai",
    };
  }

  const materi = materiTemplate
    ? materiTemplate.trim()
    : `capaian pembelajaran ${mapel}`;

  const tier = evaluatePredicateTier(nilai, kkm, thresholds);

  if (tier.predikat === "D") {
    return {
      predikat: "D",
      statusKetuntasan: "Belum Tuntas",
      deskripsi: `Perlu pendampingan dan bimbingan belajar tambahan untuk meningkatkan penguasaan materi pada ${materi}.`,
      kategori: tier.kategori,
    };
  }

  if (tier.predikat === "A") {
    return {
      predikat: "A",
      statusKetuntasan: "Tuntas",
      deskripsi: `Menunjukkan penguasaan yang sangat unggul dalam memahami seluruh materi ${materi} dengan kedisiplinan dan keterampilan yang amat baik.`,
      kategori: tier.kategori,
    };
  }

  if (tier.predikat === "B") {
    return {
      predikat: "B",
      statusKetuntasan: "Tuntas",
      deskripsi: `Menunjukkan penguasaan yang baik dan tuntas dalam memahami sebagian besar materi ${materi}.`,
      kategori: tier.kategori,
    };
  }

  return {
    predikat: "C",
    statusKetuntasan: "Tuntas",
    deskripsi: `Menunjukkan pemahaman yang cukup dan telah memenuhi kriteria ketuntasan minimal pada materi ${materi}.`,
    kategori: tier.kategori,
  };
}

/**
 * Mengambil data terpadu E-Rapor Internal seorang siswa untuk dicetak/dilihat.
 */
export async function getStudentReportCard(
  studentId: string,
  targetPeriode?: string
): Promise<StudentReportCardData | null> {
  // 1. Ambil data siswa
  const [student] = await db
    .select()
    .from(students)
    .where(eq(students.id, studentId));

  if (!student) return null;

  // 2. Tentukan periode aktif
  let activePeriode = targetPeriode;
  if (!activePeriode) {
    const [activeYear] = await db
      .select()
      .from(academicYears)
      .where(eq(academicYears.isActive, true));
    activePeriode = activeYear
      ? `${activeYear.tahunAjaran}-${activeYear.semester}`
      : DEFAULT_PERIODE;
  }
  const periodeDisplay = activePeriode.replace("-", " Semester ");

  // 3. Ambil data pendukung secara paralel
  const [
    allClasses,
    allTeachers,
    allSubjects,
    allCriteria,
    scoresRows,
    attendanceRows,
    curriculumRows,
    reportNotesRows,
    moduleEkskulMap,
  ] = await Promise.all([
    db.select().from(classes).where(eq(classes.namaKelas, student.kelas)),
    db.select().from(teachers).all(),
    db.select().from(subjects).all(),
    db.select().from(spkCriteria).all(),
    db
      .select()
      .from(spkScores)
      .where(
        and(
          eq(spkScores.studentId, student.id),
          eq(spkScores.periode, activePeriode)
        )
      )
      .all(),
    db
      .select()
      .from(attendance)
      .where(
        and(
          eq(attendance.studentId, student.id),
          eq(attendance.periode, activePeriode)
        )
      )
      .all(),
    db.select().from(curriculumTargets).all(),
    db
      .select()
      .from(studentReportNotes)
      .where(
        and(
          eq(studentReportNotes.studentId, student.id),
          eq(studentReportNotes.periode, activePeriode)
        )
      )
      .all(),
    getApprovedStudentEkskulMapForPeriod([student.id], activePeriode),
  ]);

  // Map Wali Kelas & Kepala Sekolah
  const kelasRow = allClasses[0];
  const waliKelasNama = kelasRow?.waliKelas || "Wali Kelas";
  const matchedWaliTeacher = allTeachers.find(
    (t) => t.namaLengkap.toLowerCase() === waliKelasNama.toLowerCase()
  );
  const waliKelasNip = matchedWaliTeacher?.nip || "-";

  // Data Kepala Sekolah resmi SMK Penerbangan Dirghantara
  const kepalaSekolahNama = SCHOOL_IDENTITY.pejabat.kepalaSekolah.nama;
  const kepalaSekolahNip = SCHOOL_IDENTITY.pejabat.kepalaSekolah.nip;

  // Identifikasi Mata Pelajaran yang diampu untuk kelas siswa
  const teacherById = new Map<string, string>();
  allTeachers.forEach((t) => teacherById.set(t.id, t.namaLengkap));

  const defaultKkmRow = curriculumRows.find(
    (c) => c.mapel === DEFAULT_KKM_KEY
  );
  const defaultKkm = defaultKkmRow ? defaultKkmRow.kkm : DEFAULT_KKM_FALLBACK;
  const predicateThresholds = extractPredicateThresholds(curriculumRows);
  const kkmByMapel = new Map<string, number>();
  const capaianByMapel = new Map<string, string>();
  curriculumRows.forEach((c) => {
    if (c.mapel === DEFAULT_KKM_KEY || c.mapel === PREDICATE_CONFIG_KEY) return;
    const key = c.mapel.trim().toLowerCase();
    kkmByMapel.set(key, c.kkm);
    if (c.capaianKompetensi) {
      capaianByMapel.set(key, c.capaianKompetensi);
    }
  });

  // Map scores by mapel name — hanya kriteria Nilai Akademik (selaras dengan SPK & Transkrip Siswa)
  const academicCriteriaId = findAcademicCriteriaId(allCriteria);
  const scoreByMapel = buildAcademicScoreMap(scoresRows, academicCriteriaId);

  // Susun daftar mapel unik
  const subjectItems: SubjectReportItem[] = [];
  const seenMapelNames = new Set<string>();

  for (const subj of allSubjects) {
    const assignedClasses = (subj.kelasDiampu || "")
      .split(",")
      .map((k) => k.trim())
      .filter(Boolean);

    if (assignedClasses.includes(student.kelas)) {
      const lowerName = subj.namaMapel.trim().toLowerCase();
      if (!seenMapelNames.has(lowerName)) {
        seenMapelNames.add(lowerName);

        const scoreRow = scoreByMapel.get(lowerName);
        const kkm = kkmByMapel.get(lowerName) ?? defaultKkm;
        const materiTemplate = capaianByMapel.get(lowerName);

        const { finalScore, komponen: komponenParsed } = scoreRow
          ? extractValidScore(scoreRow)
          : { finalScore: null, komponen: {} };

        const evaluation = getPredikatAndDeskripsi(
          finalScore,
          subj.namaMapel,
          kkm,
          materiTemplate,
          predicateThresholds
        );

        subjectItems.push({
          mapel: subj.namaMapel,
          guruPengampu:
            (subj.teacherId && teacherById.get(subj.teacherId)) ||
            "Guru Mata Pelajaran",
          kkm,
          nilaiAkhir: finalScore,
          predikat: evaluation.predikat,
          statusKetuntasan: evaluation.statusKetuntasan,
          deskripsi: evaluation.deskripsi,
          komponen: komponenParsed,
        });
      }
    }
  }

  // Tambahkan mapel lain jika siswa punya nilai akademik di mapel itu namun belum terdaftar
  for (const [lowerName, sc] of scoreByMapel.entries()) {
    if (!seenMapelNames.has(lowerName) && sc.mapel) {
      seenMapelNames.add(lowerName);
      const kkm = kkmByMapel.get(lowerName) ?? defaultKkm;
      const materiTemplate = capaianByMapel.get(lowerName);
      const { finalScore, komponen: komponenParsed } = extractValidScore(sc);

      const evaluation = getPredikatAndDeskripsi(
        finalScore,
        sc.mapel,
        kkm,
        materiTemplate,
        predicateThresholds
      );

      subjectItems.push({
        mapel: sc.mapel,
        guruPengampu: "Guru Mata Pelajaran",
        kkm,
        nilaiAkhir: finalScore,
        predikat: evaluation.predikat,
        statusKetuntasan: evaluation.statusKetuntasan,
        deskripsi: evaluation.deskripsi,
        komponen: komponenParsed,
      });
    }
  }

  // Hitung ringkasan nilai rapor
  const scoredSubjects = subjectItems.filter((s) => s.nilaiAkhir !== null);
  const totalNilai = scoredSubjects.reduce(
    (acc, curr) => acc + (curr.nilaiAkhir || 0),
    0
  );
  const rataRata =
    scoredSubjects.length > 0
      ? Number((totalNilai / scoredSubjects.length).toFixed(2))
      : 0;
  const jumlahTuntas = subjectItems.filter(
    (s) => s.statusKetuntasan === "Tuntas"
  ).length;
  const jumlahBelumTuntas = subjectItems.filter(
    (s) => s.statusKetuntasan === "Belum Tuntas"
  ).length;

  let predikatUmum = "-";
  if (scoredSubjects.length > 0) {
    const umumTier = evaluatePredicateTier(
      rataRata,
      defaultKkm,
      predicateThresholds
    );
    predikatUmum = `${umumTier.predikat} (${umumTier.kategori})`;
  }

  // Hitung presensi per hari (mengecualikan presensi gerbang "Umum")
  const {
    sakit,
    izin,
    alfa,
    hadir,
    total: totalAbsen,
    persentase: persentaseKehadiran,
  } = summarizeAttendanceDays(attendanceRows);

  // Catatan Wali Kelas & Ekskul (otomatis dari modul Ekstrakurikuler + fallback catatan lama)
  const noteRow = reportNotesRows[0];
  const catatanWaliKelas = noteRow?.catatanWaliKelas?.trim() || "";
  const legacyEkskulList = parseEkskulList(noteRow);
  const moduleEkskulList = moduleEkskulMap.get(student.id) || [];
  const ekskulList = mergeModuleAndLegacyEkskul(
    moduleEkskulList,
    legacyEkskulList
  );
  const primaryEkskul = ekskulList[0] || {
    nama: "",
    nilai: "",
    keterangan: "",
  };
  const statusRapor = (noteRow?.statusRapor as "Draf" | "Disahkan" | "Diterbitkan") || "Draf";
  const updatedAt = noteRow?.updatedAt || new Date().toISOString();

  return {
    student: {
      id: student.id,
      nis: student.nis,
      namaLengkap: student.namaLengkap,
      kelas: student.kelas,
      angkatan: student.angkatan,
      jenisKelamin: student.jenisKelamin,
    },
    periode: activePeriode,
    periodeDisplay,
    defaultKkm,
    predicateThresholds,
    waliKelas: {
      nama: waliKelasNama,
      nip: waliKelasNip,
    },
    kepalaSekolah: {
      nama: kepalaSekolahNama,
      nip: kepalaSekolahNip,
    },
    sekolah: {
      nama: SCHOOL_IDENTITY.namaSekolahTitle,
      npsn: SCHOOL_IDENTITY.npsn,
      alamat: SCHOOL_IDENTITY.alamat,
      telepon: SCHOOL_IDENTITY.teleponFax,
      email: SCHOOL_IDENTITY.email,
    },
    subjects: subjectItems,
    rekapNilai: {
      totalNilai: Number(totalNilai.toFixed(2)),
      rataRata,
      jumlahMapel: subjectItems.length,
      jumlahTuntas,
      jumlahBelumTuntas,
      predikatUmum,
    },
    presensi: {
      sakit,
      izin,
      alfa,
      hadir,
      total: totalAbsen,
      persentase: persentaseKehadiran,
    },
    ekskul: primaryEkskul,
    ekskulList,
    catatanWaliKelas,
    statusRapor,
    updatedAt,
  };
}

/**
 * Mengambil ringkasan data E-Rapor satu kelas untuk Wali Kelas / Admin.
 */
export async function getClassReportSummary(
  kelas: string,
  targetPeriode?: string
): Promise<{
  kelas: string;
  waliKelas: string;
  periode: string;
  defaultKkm: number;
  students: ClassReportSummaryItem[];
}> {
  // 1. Ambil data kelas
  const [kelasRow] = await db
    .select()
    .from(classes)
    .where(eq(classes.namaKelas, kelas));

  // 2. Tentukan periode
  let activePeriode = targetPeriode;
  if (!activePeriode) {
    const [activeYear] = await db
      .select()
      .from(academicYears)
      .where(eq(academicYears.isActive, true));
    activePeriode = activeYear
      ? `${activeYear.tahunAjaran}-${activeYear.semester}`
      : DEFAULT_PERIODE;
  }

  // 3. Ambil seluruh siswa aktif di kelas
  const activeStudents = await db
    .select()
    .from(students)
    .where(and(eq(students.kelas, kelas), eq(students.status, "aktif")))
    .all();

  // 4. Ambil subjek unik untuk kelas ini
  const allSubjects = await db.select().from(subjects).all();
  const seenClassMapels = new Set<string>();
  allSubjects.forEach((s) => {
    const assigned = (s.kelasDiampu || "")
      .split(",")
      .map((k) => k.trim())
      .filter(Boolean);
    if (assigned.includes(kelas)) {
      seenClassMapels.add(s.namaMapel.trim().toLowerCase());
    }
  });
  const totalMapel = seenClassMapels.size;

  // 5. Ambil data notes, scores, attendance, kriteria SPK, dan target KKM untuk kelas ini
  const [allNotes, allScores, allAttendance, curriculumRows, allCriteria] =
    await Promise.all([
      db
        .select()
        .from(studentReportNotes)
        .where(eq(studentReportNotes.periode, activePeriode))
        .all(),
      db
        .select()
        .from(spkScores)
        .where(eq(spkScores.periode, activePeriode))
        .all(),
      db
        .select()
        .from(attendance)
        .where(eq(attendance.periode, activePeriode))
        .all(),
      db.select().from(curriculumTargets).all(),
      db.select().from(spkCriteria).all(),
    ]);

  const academicCriteriaId = findAcademicCriteriaId(allCriteria);

  const defaultKkmRow = curriculumRows.find(
    (c) => c.mapel === DEFAULT_KKM_KEY
  );
  const defaultKkm = defaultKkmRow ? defaultKkmRow.kkm : DEFAULT_KKM_FALLBACK;
  const kkmByMapel = new Map<string, number>();
  curriculumRows.forEach((c) => {
    if (c.mapel === DEFAULT_KKM_KEY || c.mapel === PREDICATE_CONFIG_KEY) return;
    kkmByMapel.set(c.mapel.trim().toLowerCase(), c.kkm);
  });

  const noteByStudent = new Map<string, typeof allNotes[0]>();
  allNotes.forEach((n) => noteByStudent.set(n.studentId, n));

  const scoresByStudent = new Map<string, Array<typeof allScores[0]>>();
  allScores.forEach((sc) => {
    if (sc.mapel && sc.mapel !== "Umum") {
      let list = scoresByStudent.get(sc.studentId);
      if (!list) {
        list = [];
        scoresByStudent.set(sc.studentId, list);
      }
      list.push(sc);
    }
  });

  const attByStudent = new Map<string, Array<typeof allAttendance[0]>>();
  allAttendance.forEach((att) => {
    let list = attByStudent.get(att.studentId);
    if (!list) {
      list = [];
      attByStudent.set(att.studentId, list);
    }
    list.push(att);
  });

  const resultStudents: ClassReportSummaryItem[] = activeStudents.map((s) => {
    const studentScores = scoresByStudent.get(s.id) || [];
    const note = noteByStudent.get(s.id);
    const studentAtt = attByStudent.get(s.id) || [];

    // Kelompokkan nilai berdasarkan mapel unik untuk siswa ini (hanya kriteria akademik)
    const academicScoreByMapel = buildAcademicScoreMap(
      studentScores,
      academicCriteriaId
    );
    const mapelScoreMap = new Map<string, number>();

    academicScoreByMapel.forEach((sc, lowerMapel) => {
      const { finalScore } = extractValidScore(sc);
      if (finalScore !== null && Number.isFinite(finalScore)) {
        mapelScoreMap.set(lowerMapel, finalScore);
      }
    });

    let totalScoreSum = 0;
    let belowKkmCount = 0;
    mapelScoreMap.forEach((val, lowerMapel) => {
      totalScoreSum += val;
      const mapelKkm = kkmByMapel.get(lowerMapel) ?? defaultKkm;
      if (val < mapelKkm) {
        belowKkmCount++;
      }
    });

    const scoredSubjectCount = mapelScoreMap.size;
    const rataRata =
      scoredSubjectCount > 0
        ? Number((totalScoreSum / scoredSubjectCount).toFixed(2))
        : null;

    const statusKetuntasan = computeKetuntasanStatus(
      scoredSubjectCount,
      totalMapel,
      belowKkmCount
    );

    const { sakit, izin, alfa, hadir } = summarizeAttendanceDays(studentAtt);

    return {
      studentId: s.id,
      nis: s.nis,
      namaLengkap: s.namaLengkap,
      kelas: s.kelas,
      jenisKelamin: s.jenisKelamin,
      rataRata,
      totalNilai: Number(totalScoreSum.toFixed(2)),
      jumlahMapelTerisi: scoredSubjectCount,
      totalMapel,
      statusKetuntasan,
      statusRapor: (note?.statusRapor as "Draf" | "Disahkan" | "Diterbitkan") || "Draf",
      hasCatatan: Boolean(note?.catatanWaliKelas && note.catatanWaliKelas.trim().length > 0),
      presensi: { sakit, izin, alfa, hadir },
    };
  });

  return {
    kelas,
    waliKelas: kelasRow?.waliKelas || "Wali Kelas",
    periode: activePeriode,
    defaultKkm,
    students: resultStudents,
  };
}

/**
 * Mengambil ringkasan data E-Rapor gabungan untuk banyak / seluruh kelas secara batch.
 */
export async function getMultiClassReportSummary(
  targetClasses: string[],
  targetPeriode?: string
): Promise<{
  kelas: string;
  waliKelas: string;
  periode: string;
  defaultKkm: number;
  students: ClassReportSummaryItem[];
}> {
  let activePeriode = targetPeriode;
  if (!activePeriode) {
    const [activeYear] = await db
      .select()
      .from(academicYears)
      .where(eq(academicYears.isActive, true));
    activePeriode = activeYear
      ? `${activeYear.tahunAjaran}-${activeYear.semester}`
      : DEFAULT_PERIODE;
  }

  const curriculumRows = await db.select().from(curriculumTargets).all();
  const defaultKkmRow = curriculumRows.find(
    (c) => c.mapel === DEFAULT_KKM_KEY
  );
  const defaultKkm = defaultKkmRow ? defaultKkmRow.kkm : DEFAULT_KKM_FALLBACK;
  const kkmByMapel = new Map<string, number>();
  curriculumRows.forEach((c) => {
    if (c.mapel === DEFAULT_KKM_KEY || c.mapel === PREDICATE_CONFIG_KEY) return;
    kkmByMapel.set(c.mapel.trim().toLowerCase(), c.kkm);
  });

  if (targetClasses.length === 0) {
    return {
      kelas: "ALL",
      waliKelas: "Semua Wali Kelas",
      periode: activePeriode,
      defaultKkm,
      students: [],
    };
  }

  const [
    activeStudents,
    allSubjects,
    allNotes,
    allScores,
    allAttendance,
    allCriteria,
  ] =
    await Promise.all([
      db
        .select()
        .from(students)
        .where(
          and(
            inArray(students.kelas, targetClasses),
            eq(students.status, "aktif")
          )
        )
        .all(),
      db.select().from(subjects).all(),
      db
        .select()
        .from(studentReportNotes)
        .where(eq(studentReportNotes.periode, activePeriode))
        .all(),
      db
        .select()
        .from(spkScores)
        .where(eq(spkScores.periode, activePeriode))
        .all(),
      db
        .select()
        .from(attendance)
        .where(eq(attendance.periode, activePeriode))
        .all(),
      db.select().from(spkCriteria).all(),
    ]);

  const academicCriteriaId = findAcademicCriteriaId(allCriteria);

  // Hitung jumlah mapel unik per kelas
  const totalMapelByKelas = new Map<string, number>();
  for (const kelasName of targetClasses) {
    const seen = new Set<string>();
    allSubjects.forEach((s) => {
      const assigned = (s.kelasDiampu || "")
        .split(",")
        .map((k) => k.trim())
        .filter(Boolean);
      if (assigned.includes(kelasName)) {
        seen.add(s.namaMapel.trim().toLowerCase());
      }
    });
    totalMapelByKelas.set(kelasName, seen.size);
  }

  const noteByStudent = new Map<string, typeof allNotes[0]>();
  allNotes.forEach((n) => noteByStudent.set(n.studentId, n));

  const scoresByStudent = new Map<string, Array<typeof allScores[0]>>();
  allScores.forEach((sc) => {
    if (sc.mapel && sc.mapel !== "Umum") {
      let list = scoresByStudent.get(sc.studentId);
      if (!list) {
        list = [];
        scoresByStudent.set(sc.studentId, list);
      }
      list.push(sc);
    }
  });

  const attByStudent = new Map<string, Array<typeof allAttendance[0]>>();
  allAttendance.forEach((att) => {
    let list = attByStudent.get(att.studentId);
    if (!list) {
      list = [];
      attByStudent.set(att.studentId, list);
    }
    list.push(att);
  });

  const resultStudents: ClassReportSummaryItem[] = activeStudents.map((s) => {
    const studentScores = scoresByStudent.get(s.id) || [];
    const note = noteByStudent.get(s.id);
    const studentAtt = attByStudent.get(s.id) || [];
    const totalMapel = totalMapelByKelas.get(s.kelas) ?? 0;

    const academicScoreByMapel = buildAcademicScoreMap(
      studentScores,
      academicCriteriaId
    );
    const mapelScoreMap = new Map<string, number>();
    academicScoreByMapel.forEach((sc, lowerMapel) => {
      const { finalScore } = extractValidScore(sc);
      if (finalScore !== null && Number.isFinite(finalScore)) {
        mapelScoreMap.set(lowerMapel, finalScore);
      }
    });

    let totalScoreSum = 0;
    let belowKkmCount = 0;
    mapelScoreMap.forEach((val, lowerMapel) => {
      totalScoreSum += val;
      const mapelKkm = kkmByMapel.get(lowerMapel) ?? defaultKkm;
      if (val < mapelKkm) {
        belowKkmCount++;
      }
    });

    const scoredSubjectCount = mapelScoreMap.size;
    const rataRata =
      scoredSubjectCount > 0
        ? Number((totalScoreSum / scoredSubjectCount).toFixed(2))
        : null;

    const statusKetuntasan = computeKetuntasanStatus(
      scoredSubjectCount,
      totalMapel,
      belowKkmCount
    );

    const { sakit, izin, alfa, hadir } = summarizeAttendanceDays(studentAtt);

    return {
      studentId: s.id,
      nis: s.nis,
      namaLengkap: s.namaLengkap,
      kelas: s.kelas,
      jenisKelamin: s.jenisKelamin,
      rataRata,
      totalNilai: Number(totalScoreSum.toFixed(2)),
      jumlahMapelTerisi: scoredSubjectCount,
      totalMapel,
      statusKetuntasan,
      statusRapor:
        (note?.statusRapor as "Draf" | "Disahkan" | "Diterbitkan") || "Draf",
      hasCatatan: Boolean(
        note?.catatanWaliKelas && note.catatanWaliKelas.trim().length > 0
      ),
      presensi: { sakit, izin, alfa, hadir },
    };
  });

  return {
    kelas: "ALL",
    waliKelas: `Seluruh Kelas (${targetClasses.length} Kelas)`,
    periode: activePeriode,
    defaultKkm,
    students: resultStudents,
  };
}

/**
 * Mengambil data rapor lengkap untuk cetak massal (satu kelas, multi kelas, atau seluruh kelas)
 * secara batch (tanpa N+1 query) agar cepat dan aman untuk ratusan siswa sekaligus.
 */
export async function getBulkStudentReportCards(params: {
  kelasList: string[];
  statusRapor?: string;
  ketuntasan?: string;
  sortBy?: string;
  periode?: string;
}): Promise<{
  periode: string;
  defaultKkm: number;
  reports: StudentReportCardData[];
}> {
  const {
    kelasList,
    statusRapor = "all",
    ketuntasan = "all",
    sortBy = "nama_asc",
    periode,
  } = params;

  let activePeriode = periode;
  if (!activePeriode) {
    const [activeYear] = await db
      .select()
      .from(academicYears)
      .where(eq(academicYears.isActive, true));
    activePeriode = activeYear
      ? `${activeYear.tahunAjaran}-${activeYear.semester}`
      : DEFAULT_PERIODE;
  }
  const periodeDisplay = activePeriode.replace("-", " Semester ");

  const curriculumRows = await db.select().from(curriculumTargets).all();
  const defaultKkm =
    curriculumRows.find((c) => c.mapel === DEFAULT_KKM_KEY)?.kkm ??
    DEFAULT_KKM_FALLBACK;

  if (kelasList.length === 0) {
    return { periode: activePeriode, defaultKkm, reports: [] };
  }

  const activeStudents = await db
    .select()
    .from(students)
    .where(and(inArray(students.kelas, kelasList), eq(students.status, "aktif")))
    .all();

  if (activeStudents.length === 0) {
    return { periode: activePeriode, defaultKkm, reports: [] };
  }

  const studentIds = activeStudents.map((s) => s.id);

  // Batch fetch seluruh data pendukung dalam 1 ronde paralel (bukan N+1 per siswa)
  const [
    allClasses,
    allTeachers,
    allSubjects,
    allScores,
    allAttendance,
    allReportNotes,
    allCriteria,
    moduleEkskulMap,
  ] = await Promise.all([
    db.select().from(classes).where(inArray(classes.namaKelas, kelasList)).all(),
    db.select().from(teachers).all(),
    db.select().from(subjects).all(),
    db
      .select()
      .from(spkScores)
      .where(
        and(
          inArray(spkScores.studentId, studentIds),
          eq(spkScores.periode, activePeriode)
        )
      )
      .all(),
    db
      .select()
      .from(attendance)
      .where(
        and(
          inArray(attendance.studentId, studentIds),
          eq(attendance.periode, activePeriode)
        )
      )
      .all(),
    db
      .select()
      .from(studentReportNotes)
      .where(
        and(
          inArray(studentReportNotes.studentId, studentIds),
          eq(studentReportNotes.periode, activePeriode)
        )
      )
      .all(),
    db.select().from(spkCriteria).all(),
    getApprovedStudentEkskulMapForPeriod(studentIds, activePeriode),
  ]);

  const academicCriteriaId = findAcademicCriteriaId(allCriteria);

  const classByName = new Map(allClasses.map((c) => [c.namaKelas, c]));
  const teacherById = new Map(allTeachers.map((t) => [t.id, t.namaLengkap]));
  const teacherNipByLowerName = new Map(
    allTeachers.map((t) => [t.namaLengkap.toLowerCase(), t.nip || "-"])
  );

  const predicateThresholds = extractPredicateThresholds(curriculumRows);
  const kkmByMapel = new Map<string, number>();
  const capaianByMapel = new Map<string, string>();
  curriculumRows.forEach((c) => {
    if (c.mapel === DEFAULT_KKM_KEY || c.mapel === PREDICATE_CONFIG_KEY) return;
    const key = c.mapel.trim().toLowerCase();
    kkmByMapel.set(key, c.kkm);
    if (c.capaianKompetensi) {
      capaianByMapel.set(key, c.capaianKompetensi);
    }
  });

  const scoresByStudent = new Map<string, Array<(typeof allScores)[0]>>();
  allScores.forEach((sc) => {
    let list = scoresByStudent.get(sc.studentId);
    if (!list) {
      list = [];
      scoresByStudent.set(sc.studentId, list);
    }
    list.push(sc);
  });

  const attByStudent = new Map<string, Array<(typeof allAttendance)[0]>>();
  allAttendance.forEach((att) => {
    let list = attByStudent.get(att.studentId);
    if (!list) {
      list = [];
      attByStudent.set(att.studentId, list);
    }
    list.push(att);
  });

  const noteByStudent = new Map(allReportNotes.map((n) => [n.studentId, n]));

  const kepalaSekolahNama = SCHOOL_IDENTITY.pejabat.kepalaSekolah.nama;
  const kepalaSekolahNip = SCHOOL_IDENTITY.pejabat.kepalaSekolah.nip;

  let reports: StudentReportCardData[] = activeStudents.map((student) => {
    const kelasRow = classByName.get(student.kelas);
    const waliKelasNama = kelasRow?.waliKelas || "Wali Kelas";
    const waliKelasNip =
      teacherNipByLowerName.get(waliKelasNama.toLowerCase()) || "-";

    const scoresRows = scoresByStudent.get(student.id) || [];
    const attendanceRows = attByStudent.get(student.id) || [];
    const noteRow = noteByStudent.get(student.id);

    const scoreByMapel = buildAcademicScoreMap(scoresRows, academicCriteriaId);

    const subjectItems: SubjectReportItem[] = [];
    const seenMapelNames = new Set<string>();

    for (const subj of allSubjects) {
      const assignedClasses = (subj.kelasDiampu || "")
        .split(",")
        .map((k) => k.trim())
        .filter(Boolean);

      if (assignedClasses.includes(student.kelas)) {
        const lowerName = subj.namaMapel.trim().toLowerCase();
        if (!seenMapelNames.has(lowerName)) {
          seenMapelNames.add(lowerName);

          const scoreRow = scoreByMapel.get(lowerName);
          const kkm = kkmByMapel.get(lowerName) ?? defaultKkm;
          const materiTemplate = capaianByMapel.get(lowerName);

          const { finalScore, komponen: komponenParsed } = scoreRow
            ? extractValidScore(scoreRow)
            : { finalScore: null, komponen: {} };

          const evaluation = getPredikatAndDeskripsi(
            finalScore,
            subj.namaMapel,
            kkm,
            materiTemplate,
            predicateThresholds
          );

          subjectItems.push({
            mapel: subj.namaMapel,
            guruPengampu:
              (subj.teacherId && teacherById.get(subj.teacherId)) ||
              "Guru Mata Pelajaran",
            kkm,
            nilaiAkhir: finalScore,
            predikat: evaluation.predikat,
            statusKetuntasan: evaluation.statusKetuntasan,
            deskripsi: evaluation.deskripsi,
            komponen: komponenParsed,
          });
        }
      }
    }

    for (const [lowerName, sc] of scoreByMapel.entries()) {
      if (!seenMapelNames.has(lowerName) && sc.mapel) {
        seenMapelNames.add(lowerName);
        const kkm = kkmByMapel.get(lowerName) ?? defaultKkm;
        const materiTemplate = capaianByMapel.get(lowerName);
        const { finalScore, komponen: komponenParsed } = extractValidScore(sc);

        const evaluation = getPredikatAndDeskripsi(
          finalScore,
          sc.mapel,
          kkm,
          materiTemplate,
          predicateThresholds
        );

        subjectItems.push({
          mapel: sc.mapel,
          guruPengampu: "Guru Mata Pelajaran",
          kkm,
          nilaiAkhir: finalScore,
          predikat: evaluation.predikat,
          statusKetuntasan: evaluation.statusKetuntasan,
          deskripsi: evaluation.deskripsi,
          komponen: komponenParsed,
        });
      }
    }

    const scoredSubjects = subjectItems.filter((s) => s.nilaiAkhir !== null);
    const totalNilai = scoredSubjects.reduce(
      (acc, curr) => acc + (curr.nilaiAkhir || 0),
      0
    );
    const rataRata =
      scoredSubjects.length > 0
        ? Number((totalNilai / scoredSubjects.length).toFixed(2))
        : 0;
    const jumlahTuntas = subjectItems.filter(
      (s) => s.statusKetuntasan === "Tuntas"
    ).length;
    const jumlahBelumTuntas = subjectItems.filter(
      (s) => s.statusKetuntasan === "Belum Tuntas"
    ).length;

    let predikatUmum = "-";
    if (scoredSubjects.length > 0) {
      const umumTier = evaluatePredicateTier(
        rataRata,
        defaultKkm,
        predicateThresholds
      );
      predikatUmum = `${umumTier.predikat} (${umumTier.kategori})`;
    }

    const {
      sakit,
      izin,
      alfa,
      hadir,
      total: totalAbsen,
      persentase: persentaseKehadiran,
    } = summarizeAttendanceDays(attendanceRows);

    return {
      student: {
        id: student.id,
        nis: student.nis,
        namaLengkap: student.namaLengkap,
        kelas: student.kelas,
        angkatan: student.angkatan,
        jenisKelamin: student.jenisKelamin,
      },
      periode: activePeriode,
      periodeDisplay,
      defaultKkm,
      predicateThresholds,
      waliKelas: { nama: waliKelasNama, nip: waliKelasNip },
      kepalaSekolah: { nama: kepalaSekolahNama, nip: kepalaSekolahNip },
      sekolah: {
        nama: SCHOOL_IDENTITY.namaSekolahTitle,
        npsn: SCHOOL_IDENTITY.npsn,
        alamat: SCHOOL_IDENTITY.alamat,
        telepon: SCHOOL_IDENTITY.teleponFax,
        email: SCHOOL_IDENTITY.email,
      },
      subjects: subjectItems,
      rekapNilai: {
        totalNilai: Number(totalNilai.toFixed(2)),
        rataRata,
        jumlahMapel: subjectItems.length,
        jumlahTuntas,
        jumlahBelumTuntas,
        predikatUmum,
      },
      presensi: {
        sakit,
        izin,
        alfa,
        hadir,
        total: totalAbsen,
        persentase: persentaseKehadiran,
      },
      ...(() => {
        const legacyEkskulList = parseEkskulList(noteRow);
        const moduleEkskulList = moduleEkskulMap.get(student.id) || [];
        const parsedEkskulList = mergeModuleAndLegacyEkskul(
          moduleEkskulList,
          legacyEkskulList
        );
        return {
          ekskul: parsedEkskulList[0] || {
            nama: "",
            nilai: "",
            keterangan: "",
          },
          ekskulList: parsedEkskulList,
        };
      })(),
      catatanWaliKelas: noteRow?.catatanWaliKelas?.trim() || "",
      statusRapor:
        (noteRow?.statusRapor as "Draf" | "Disahkan" | "Diterbitkan") || "Draf",
      updatedAt: noteRow?.updatedAt || new Date().toISOString(),
    };
  });

  // Filter status rapor (Draf | Disahkan | Diterbitkan)
  if (statusRapor && statusRapor !== "all") {
    reports = reports.filter((r) => r.statusRapor === statusRapor);
  }

  // Filter ketuntasan nilai
  if (ketuntasan && ketuntasan !== "all") {
    if (ketuntasan === "Semua Tuntas") {
      reports = reports.filter(
        (r) =>
          r.rekapNilai.jumlahMapel > 0 &&
          r.rekapNilai.jumlahBelumTuntas === 0 &&
          r.rekapNilai.jumlahTuntas === r.rekapNilai.jumlahMapel
      );
    } else if (ketuntasan === "Perlu Perbaikan") {
      reports = reports.filter((r) => r.rekapNilai.jumlahBelumTuntas > 0);
    }
  }

  // Pengurutan lembar rapor
  reports.sort((a, b) => {
    if (kelasList.length > 1 && a.student.kelas !== b.student.kelas) {
      return a.student.kelas.localeCompare(b.student.kelas);
    }
    if (sortBy === "nis_asc") {
      return a.student.nis.localeCompare(b.student.nis);
    }
    if (sortBy === "rata_desc") {
      return (b.rekapNilai.rataRata || 0) - (a.rekapNilai.rataRata || 0);
    }
    return a.student.namaLengkap.localeCompare(b.student.namaLengkap);
  });

  return { periode: activePeriode, defaultKkm, reports };
}

