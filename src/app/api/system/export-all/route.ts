import { NextResponse } from "next/server";
import { db } from "@/db";
import {
  students,
  teachers,
  attendance,
  spkScores,
  spkCriteria,
  classes,
  subjects,
  spkGradingCategories,
  academicYears,
  studentViolations,
  violationTypes,
  warningLetters,
  counselingSessions,
  dispensationLetters,
  homeVisitLetters,
  studentReportNotes,
  curriculumTargets,
  activityLogs,
  extracurriculars,
  extracurricularEnrollments,
  libraryBooks,
  libraryLoans,
  lmsMaterials,
  lmsAssignments,
  lmsSubmissions,
  madingPosts,
  whatsappLogs,
  parentAcknowledgements,
} from "@/db/schema";
import { desc } from "drizzle-orm";
import {
  buildStyledWorkbookBuffer,
  attendanceStatusCellStyle,
  podiumRowStyle,
  scoreCellStyle,
  statusBadgeCellStyle,
  type StyledSheetConfig,
  type StyledColumnDef,
  type ExcelCellValue,
} from "@/lib/excel-styled";
import { calculateSPK } from "@/lib/spk";
import { getTodayWIB } from "@/lib/utils";
import { getRequestAuth, getRequestIp } from "@/lib/rbac-server";
import { logActivity } from "@/lib/audit-server";
import { ensureExtracurricularTables } from "@/lib/ekskul-db";
import { ensureParentAcknowledgementsTable } from "@/lib/parent-monitoring-db";
import { ensureLibraryTables } from "@/lib/library-db";
import { ensureLmsTables } from "@/lib/lms-db";
import { ensureMadingTables } from "@/lib/mading-db";
import { getAnonymizedBackupSummaryServer } from "@/lib/evaluations-server";
import {
  PARENT_ACK_TYPE_LABELS,
  type ParentAckReferenceType,
} from "@/lib/parent-monitoring";
import { formatPhoneDisplay } from "@/lib/whatsapp";
import { formatWibDateTime, sanitizeExcelCell } from "@/lib/lms";
import { getLibrarySettings } from "@/lib/library-server";
import {
  calculateLoanFine,
  computeEffectiveLoanStatus,
  formatRupiah,
  type LibraryLoanStatus,
} from "@/lib/library";
import {
  DEFAULT_KKM_KEY,
  PREDICATE_CONFIG_KEY,
  parsePredicateThresholds,
} from "@/lib/erapor-utils";

// GET /api/system/export-all — Export all operational data as a multi-sheet Excel file
export async function GET() {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canAccessDataManagement) {
    return NextResponse.json(
      { error: "Akses ditolak. Ekspor penuh hanya untuk Admin dan Superadmin." },
      { status: 403 }
    );
  }

  try {
    await ensureExtracurricularTables();
    await ensureParentAcknowledgementsTable();
    await ensureLibraryTables();
    await ensureLmsTables();
    await ensureMadingTables();

    // Fetch all data
    const allStudents = await db.select().from(students);
    const allTeachers = await db.select().from(teachers);
    const allClasses = await db.select().from(classes);
    const allSubjects = await db.select().from(subjects);
    const allAttendance = await db.select().from(attendance);
    const allScores = await db.select().from(spkScores);
    const allCriteria = await db.select().from(spkCriteria);
    const allGradingCats = await db.select().from(spkGradingCategories);
    const allAcademicYears = await db.select().from(academicYears);
    const allViolationTypes = await db.select().from(violationTypes);
    const allViolations = await db.select().from(studentViolations);
    const allWarningLetters = await db.select().from(warningLetters);
    const allCounseling = await db.select().from(counselingSessions);
    const allDispensations = await db.select().from(dispensationLetters);
    const allHomeVisits = await db.select().from(homeVisitLetters);
    const allReportNotes = await db.select().from(studentReportNotes);
    const allCurriculum = await db.select().from(curriculumTargets);
    const allExtracurriculars = await db.select().from(extracurriculars);
    const allEkskulEnrollments = await db.select().from(extracurricularEnrollments);
    const allLibraryBooks = await db.select().from(libraryBooks);
    const allLibraryLoans = await db.select().from(libraryLoans);
    const allLmsMaterials = await db.select().from(lmsMaterials);
    const allLmsAssignments = await db.select().from(lmsAssignments);
    const allLmsSubmissions = await db.select().from(lmsSubmissions);
    const allMadingPosts = await db.select().from(madingPosts);
    const allWhatsappLogs = await db
      .select()
      .from(whatsappLogs)
      .orderBy(desc(whatsappLogs.createdAt))
      .limit(2000)
      .all()
      .catch(() => []);
    const allParentAcknowledgements = await db
      .select()
      .from(parentAcknowledgements)
      .orderBy(desc(parentAcknowledgements.acknowledgedAt))
      .all();
    const evalBackup = await getAnonymizedBackupSummaryServer();
    const lmsAssignmentById = new Map(allLmsAssignments.map((a) => [a.id, a]));
    const librarySettingsData = await getLibrarySettings();
    const todayWib = getTodayWIB();
    const allAuditLogs = await db.select().from(activityLogs);

    const libraryBookById = new Map(allLibraryBooks.map((b) => [b.id, b]));

    const ekskulById = new Map(allExtracurriculars.map((e) => [e.id, e]));
    const approvedEkskulsByStudentPeriode = new Map<string, string[]>();
    for (const enr of allEkskulEnrollments) {
      if (enr.status !== "Disetujui") continue;
      const ekskulName = ekskulById.get(enr.extracurricularId)?.nama;
      if (!ekskulName) continue;
      const key = `${enr.studentId}::${enr.periode}`;
      const list = approvedEkskulsByStudentPeriode.get(key) || [];
      list.push(
        enr.nilaiPredikat ? `${ekskulName} (${enr.nilaiPredikat})` : ekskulName
      );
      approvedEkskulsByStudentPeriode.set(key, list);
    }

    const sheets: StyledSheetConfig[] = [];
    const backupDate = getTodayWIB();
    const pushTableSheet = (
      name: string,
      title: string,
      columns: StyledColumnDef[],
      rows: Array<Record<string, ExcelCellValue>>,
      options?: Pick<StyledSheetConfig, "theme" | "rowStyle" | "landscape">
    ) => {
      sheets.push({
        name,
        title,
        theme: options?.theme ?? "obsidian",
        landscape: options?.landscape ?? columns.length > 5,
        metadata: [
          { label: "Tanggal Backup", value: backupDate },
          { label: "Jumlah Baris", value: `${rows.length} Data` },
        ],
        columns,
        rows,
        rowStyle: options?.rowStyle,
      });
    };

    // Pre-create Maps to optimize lookups to O(1)
    const studentMap = new Map(allStudents.map(s => [s.id, s]));
    const teacherMap = new Map(allTeachers.map(t => [t.id, t]));
    const criteriaMap = new Map(allCriteria.map(c => [c.id, c]));

    // Group teacher subjects by teacherId
    const teacherSubjsMap = new Map<string, string[]>();
    for (const ts of allSubjects) {
      if (!ts.teacherId) continue;
      let subjs = teacherSubjsMap.get(ts.teacherId);
      if (!subjs) {
        subjs = [];
        teacherSubjsMap.set(ts.teacherId, subjs);
      }
      subjs.push(ts.namaMapel);
    }

    // Map of mapel to classes where attendance has been taken
    const mapelClassesMap = new Map<string, Set<string>>();
    for (const att of allAttendance) {
      if (att.mapel) {
        const student = studentMap.get(att.studentId);
        if (student?.kelas) {
          let set = mapelClassesMap.get(att.mapel);
          if (!set) {
            set = new Set();
            mapelClassesMap.set(att.mapel, set);
          }
          set.add(student.kelas);
        }
      }
    }

    // Sheet 1: Siswa
    const siswaData = allStudents.map(s => ({
      ID: s.id,
      NIS: s.nis,
      NamaLengkap: sanitizeExcelCell(s.namaLengkap),
      Kelas: s.kelas,
      Angkatan: s.angkatan,
      JenisKelamin: s.jenisKelamin,
      NamaOrtu: sanitizeExcelCell(s.namaOrtu || "-"),
      NoWaOrtu: s.noWaOrtu ? formatPhoneDisplay(s.noWaOrtu) : "-",
      WaOptIn: s.waOptIn ? "Aktif" : "Nonaktif",
      Status: s.status,
    }));
    pushTableSheet(
      "Data Siswa",
      "Cadangan Data Siswa",
      [
        { key: "ID", header: "ID", minWidth: 16, align: "left" },
        { key: "NIS", header: "NIS", minWidth: 14, align: "center", numFmt: "@" },
        { key: "NamaLengkap", header: "Nama Lengkap", minWidth: 26, align: "left" },
        { key: "Kelas", header: "Kelas", width: 12, align: "center" },
        { key: "Angkatan", header: "Angkatan", width: 12, align: "center", numFmt: "@" },
        { key: "JenisKelamin", header: "Jenis Kelamin", width: 14, align: "center" },
        { key: "NamaOrtu", header: "Nama Orang Tua", minWidth: 22, align: "left" },
        { key: "NoWaOrtu", header: "Nomor WA Orang Tua", width: 20, align: "center", numFmt: "@" },
        { key: "WaOptIn", header: "Notifikasi WA", width: 14, align: "center" },
        { key: "Status", header: "Status", width: 13, align: "center", semanticStyle: statusBadgeCellStyle },
      ],
      siswaData
    );

    // Sheet 2: Guru
    const guruData = allTeachers.map(t => ({
      ID: t.id,
      NIP: t.nip,
      NamaLengkap: t.namaLengkap,
      Status: t.status,
    }));
    pushTableSheet(
      "Data Guru",
      "Cadangan Data Guru",
      [
        { key: "ID", header: "ID", minWidth: 16, align: "left" },
        { key: "NIP", header: "NIP", minWidth: 18, align: "center", numFmt: "@" },
        { key: "NamaLengkap", header: "Nama Lengkap", minWidth: 28, align: "left" },
        { key: "Status", header: "Status", width: 13, align: "center", semanticStyle: statusBadgeCellStyle },
      ],
      guruData
    );

    // Sheet 3: Kelas
    const kelasData = allClasses.map(c => ({
      ID: c.id,
      NamaKelas: c.namaKelas,
      Tingkat: c.tingkat,
      WaliKelas: c.waliKelas || "",
    }));
    pushTableSheet(
      "Data Kelas",
      "Cadangan Data Kelas",
      [
        { key: "ID", header: "ID", minWidth: 16, align: "left" },
        { key: "NamaKelas", header: "Nama Kelas", width: 16, align: "center" },
        { key: "Tingkat", header: "Tingkat", width: 12, align: "center" },
        { key: "WaliKelas", header: "Wali Kelas", minWidth: 26, align: "left" },
      ],
      kelasData
    );

    // Sheet 4: Mapel
    const mapelData = allSubjects.map(s => {
      const teacher = s.teacherId ? teacherMap.get(s.teacherId) : null;
      return {
        ID: s.id,
        NamaMapel: s.namaMapel,
        GuruPengampu: teacher ? teacher.namaLengkap : "",
        KelasDiampu: s.kelasDiampu || "",
      };
    });
    pushTableSheet(
      "Data Mapel",
      "Cadangan Data Mata Pelajaran",
      [
        { key: "ID", header: "ID", minWidth: 16, align: "left" },
        { key: "NamaMapel", header: "Nama Mapel", minWidth: 24, align: "left" },
        { key: "GuruPengampu", header: "Guru Pengampu", minWidth: 26, align: "left" },
        { key: "KelasDiampu", header: "Kelas Diampu", minWidth: 22, align: "left", wrapText: true },
      ],
      mapelData
    );

    // Sheet 5: Absensi
    const absensiData = allAttendance.map(a => {
      const student = studentMap.get(a.studentId);
      return {
        Tanggal: a.tanggal,
        NIS: student?.nis || a.studentId,
        NamaSiswa: student?.namaLengkap || "-",
        Mapel: a.mapel || "Umum",
        Status: a.status,
        Periode: a.periode,
      };
    });
    pushTableSheet(
      "Data Absensi",
      "Cadangan Data Presensi",
      [
        { key: "Tanggal", header: "Tanggal", width: 14, align: "center" },
        { key: "NIS", header: "NIS", minWidth: 14, align: "center", numFmt: "@" },
        { key: "NamaSiswa", header: "Nama Siswa", minWidth: 26, align: "left" },
        { key: "Mapel", header: "Mata Pelajaran", minWidth: 20, align: "left" },
        { key: "Status", header: "Status", width: 13, align: "center", semanticStyle: attendanceStatusCellStyle },
        { key: "Periode", header: "Periode", width: 18, align: "center" },
      ],
      absensiData
    );

    // Sheet 6: Nilai SPK
    const nilaiData = allScores.map(sc => {
      const student = studentMap.get(sc.studentId);
      const crit = criteriaMap.get(sc.criteriaId);
      return {
        NIS: student?.nis || sc.studentId,
        NamaSiswa: student?.namaLengkap || "-",
        Kriteria: crit?.namaKriteria || sc.criteriaId,
        Mapel: sc.mapel || "Umum",
        Nilai: sc.nilai,
        Details: sc.details || "",
        Periode: sc.periode,
      };
    });
    pushTableSheet(
      "Data Nilai",
      "Cadangan Data Penilaian SPK",
      [
        { key: "NIS", header: "NIS", minWidth: 14, align: "center", numFmt: "@" },
        { key: "NamaSiswa", header: "Nama Siswa", minWidth: 26, align: "left" },
        { key: "Kriteria", header: "Kriteria", minWidth: 18, align: "left" },
        { key: "Mapel", header: "Mata Pelajaran", minWidth: 20, align: "left" },
        { key: "Nilai", header: "Nilai", width: 12, align: "center", semanticStyle: scoreCellStyle },
        { key: "Details", header: "Rincian", minWidth: 24, maxWidth: 40, align: "left", wrapText: true },
        { key: "Periode", header: "Periode", width: 18, align: "center" },
      ],
      nilaiData
    );

    // Sheet 7: Kriteria SPK
    const criteriaData = allCriteria.map(c => ({
      ID: c.id,
      NamaKriteria: c.namaKriteria,
      Bobot: c.bobot,
      Tipe: c.tipe,
      Deskripsi: c.deskripsi || "",
    }));
    pushTableSheet(
      "Kriteria SPK",
      "Cadangan Kriteria SPK SAW",
      [
        { key: "ID", header: "ID", minWidth: 16, align: "left" },
        { key: "NamaKriteria", header: "Nama Kriteria", minWidth: 24, align: "left" },
        { key: "Bobot", header: "Bobot (%)", width: 12, align: "center" },
        { key: "Tipe", header: "Tipe", width: 14, align: "center" },
        { key: "Deskripsi", header: "Deskripsi", minWidth: 30, align: "left", wrapText: true },
      ],
      criteriaData
    );

    // Sheet 7b: Kategori Penilaian & Periode Akademik
    const gradingCatsData = allGradingCats.map(gc => ({
      Kelas: gc.kelas,
      Mapel: gc.mapel,
      Kriteria: criteriaMap.get(gc.criteriaId)?.namaKriteria || gc.criteriaId,
      Kategori: gc.categories,
      Periode: gc.periode,
    }));
    pushTableSheet(
      "Kategori Penilaian",
      "Cadangan Kategori Penilaian",
      [
        { key: "Kelas", header: "Kelas", width: 12, align: "center" },
        { key: "Mapel", header: "Mata Pelajaran", minWidth: 20, align: "left" },
        { key: "Kriteria", header: "Kriteria", minWidth: 18, align: "left" },
        { key: "Kategori", header: "Daftar Kategori", minWidth: 26, align: "left", wrapText: true },
        { key: "Periode", header: "Periode", width: 18, align: "center" },
      ],
      gradingCatsData
    );

    const academicYearsData = allAcademicYears.map(ay => ({
      TahunAjaran: ay.tahunAjaran,
      Semester: ay.semester,
      Status: ay.isActive ? "Aktif" : "Arsip",
    }));
    pushTableSheet(
      "Periode Akademik",
      "Cadangan Periode Tahun Ajaran",
      [
        { key: "TahunAjaran", header: "Tahun Ajaran", width: 18, align: "center" },
        { key: "Semester", header: "Semester", width: 14, align: "center" },
        { key: "Status", header: "Status", width: 14, align: "center", semanticStyle: statusBadgeCellStyle },
      ],
      academicYearsData
    );

    // Sheet 8: Penugasan Guru-Kelas (derived from waliKelas + attendance-based assignments)
    const guruKelasRows: { NIP: string; NamaGuru: string; Kelas: string; Peran: string }[] = [];

    // 1) From waliKelas assignments in classes table
    for (const cls of allClasses) {
      if (cls.waliKelas) {
        const teacher = allTeachers.find(t => t.namaLengkap === cls.waliKelas);
        guruKelasRows.push({
          NIP: teacher?.nip || "-",
          NamaGuru: cls.waliKelas,
          Kelas: cls.namaKelas,
          Peran: "Wali Kelas",
        });
      }
    }

    // 2) From subjects table
    for (const teacher of allTeachers) {
      const mySubjects = allSubjects.filter(s => s.teacherId === teacher.id);
      const classesFromSubjects = new Set<string>();
      
      for (const s of mySubjects) {
         if (s.kelasDiampu) {
            s.kelasDiampu.split(",").forEach(k => {
               if (k.trim()) classesFromSubjects.add(k.trim());
            });
         }
      }

      for (const kelasName of classesFromSubjects) {
        // Avoid duplicate if already added as waliKelas
        const alreadyAdded = guruKelasRows.some(
          r => r.NamaGuru === teacher.namaLengkap && r.Kelas === kelasName
        );
        if (!alreadyAdded) {
          guruKelasRows.push({
            NIP: teacher.nip,
            NamaGuru: teacher.namaLengkap,
            Kelas: kelasName,
            Peran: "Guru Mapel",
          });
        }
      }
    }

    // Sheet 8b: Guru-Mapel
    const tSubjData = allSubjects.filter(s => s.teacherId).map(ts => {
      const teacher = teacherMap.get(ts.teacherId!);
      return { NIP: teacher?.nip || ts.teacherId, NamaGuru: teacher?.namaLengkap || "-", Mapel: ts.namaMapel, KelasDiampu: ts.kelasDiampu || "-" };
    });
    pushTableSheet(
      "Guru-Kelas",
      "Cadangan Penugasan Guru-Kelas",
      [
        { key: "NIP", header: "NIP", minWidth: 16, align: "center", numFmt: "@" },
        { key: "NamaGuru", header: "Nama Guru", minWidth: 26, align: "left" },
        { key: "Kelas", header: "Kelas", width: 12, align: "center" },
        { key: "Peran", header: "Peran", width: 16, align: "center" },
      ],
      guruKelasRows
    );
    pushTableSheet(
      "Guru-Mapel",
      "Cadangan Penugasan Guru-Mapel",
      [
        { key: "NIP", header: "NIP", minWidth: 16, align: "center", numFmt: "@" },
        { key: "NamaGuru", header: "Nama Guru", minWidth: 26, align: "left" },
        { key: "Mapel", header: "Mata Pelajaran", minWidth: 22, align: "left" },
        { key: "KelasDiampu", header: "Kelas Diampu", minWidth: 22, align: "left", wrapText: true },
      ],
      tSubjData
    );

    // Sheet 9: Leaderboard SPK (Umum)
    const spkLeaderboard = await calculateSPK("umum");
    const leaderboardData = spkLeaderboard.map(d => ({
      Rank: d.rank,
      NIS: d.nis,
      NamaSiswa: d.namaLengkap,
      Kelas: d.kelas,
      Skor_SPK: Number(d.rawScore.toFixed(4)),
      Persentase: d.persentase + "%",
    }));
    pushTableSheet(
      "Leaderboard Umum",
      "Leaderboard SPK SAW (Umum)",
      [
        { key: "Rank", header: "Peringkat", width: 12, align: "center" },
        { key: "NIS", header: "NIS", minWidth: 14, align: "center", numFmt: "@" },
        { key: "NamaSiswa", header: "Nama Siswa", minWidth: 28, align: "left" },
        { key: "Kelas", header: "Kelas", width: 12, align: "center" },
        { key: "Skor_SPK", header: "Skor SPK", width: 14, align: "center", numFmt: "0.0000" },
        { key: "Persentase", header: "Persentase (%)", width: 16, align: "center", semanticStyle: scoreCellStyle },
      ],
      leaderboardData,
      { theme: "royal", rowStyle: (row) => podiumRowStyle(row.Rank) }
    );

    // Leaderboards for each class
    for (const c of allClasses) {
      const classStudents = spkLeaderboard.filter(d => d.kelas === c.namaKelas);
      const sortedClass = classStudents.sort((a, b) => b.rawScore - a.rawScore || a.namaLengkap.localeCompare(b.namaLengkap));
      const spkClass = sortedClass.map((s, idx) => ({ ...s, rank: idx + 1 }));

      const classData = spkClass.map(d => ({
        Rank: d.rank,
        NIS: d.nis,
        NamaSiswa: d.namaLengkap,
        Skor_SPK: Number(d.rawScore.toFixed(4)),
        Persentase: d.persentase + "%",
      }));
      const sheetName = `Leaderboard ${c.namaKelas}`.substring(0, 31);
      pushTableSheet(
        sheetName,
        `Leaderboard SPK SAW — Kelas ${c.namaKelas}`,
        [
          { key: "Rank", header: "Peringkat", width: 12, align: "center" },
          { key: "NIS", header: "NIS", minWidth: 14, align: "center", numFmt: "@" },
          { key: "NamaSiswa", header: "Nama Siswa", minWidth: 28, align: "left" },
          { key: "Skor_SPK", header: "Skor SPK", width: 14, align: "center", numFmt: "0.0000" },
          { key: "Persentase", header: "Persentase (%)", width: 16, align: "center", semanticStyle: scoreCellStyle },
        ],
        classData,
        { theme: "royal", rowStyle: (row) => podiumRowStyle(row.Rank) }
      );
    }

    // Sheet Tambahan: Buku Poin Pelanggaran, Surat Peringatan, Konseling BK, Dispensasi, Home Visit, E-Rapor, KKM, & Audit Log
    const vTypeMap = new Map(allViolationTypes.map((vt) => [vt.id, vt]));
    pushTableSheet(
      "Pelanggaran",
      "Riwayat Buku Poin Pelanggaran Siswa",
      [
        { key: "Tanggal", header: "Tanggal", width: 14, align: "center" },
        { key: "Periode", header: "Periode", width: 18, align: "center" },
        { key: "NIS", header: "NIS", width: 14, align: "center", numFmt: "@" },
        { key: "NamaSiswa", header: "Nama Siswa", minWidth: 24 },
        { key: "Kelas", header: "Kelas", width: 12, align: "center" },
        { key: "Pelanggaran", header: "Jenis Pelanggaran", minWidth: 26 },
        { key: "Poin", header: "Poin", width: 10, align: "center" },
        { key: "Status", header: "Status", width: 16, align: "center" },
        { key: "Pelapor", header: "Dilaporkan Oleh", minWidth: 20 },
      ],
      allViolations.map((v) => {
        const st = studentMap.get(v.studentId);
        const vt = vTypeMap.get(v.violationTypeId);
        return {
          Tanggal: v.tanggal,
          Periode: v.periode || "-",
          NIS: st?.nis || "-",
          NamaSiswa: st?.namaLengkap || "-",
          Kelas: st?.kelas || "-",
          Pelanggaran: vt?.namaPelanggaran || "-",
          Poin: v.poin,
          Status: v.status,
          Pelapor: v.reportedBy,
        };
      }),
      { theme: "obsidian" }
    );

    pushTableSheet(
      "Surat Peringatan",
      "Arsip Surat Peringatan (SP 1 / SP 2 / SP 3)",
      [
        { key: "NomorSurat", header: "Nomor Surat", minWidth: 24 },
        { key: "Tanggal", header: "Tanggal Terbit", width: 14, align: "center" },
        { key: "NIS", header: "NIS", width: 14, align: "center", numFmt: "@" },
        { key: "NamaSiswa", header: "Nama Siswa", minWidth: 24 },
        { key: "Tingkat", header: "Tingkat SP", width: 12, align: "center" },
        { key: "Poin", header: "Total Poin", width: 12, align: "center" },
        { key: "StatusPanggilan", header: "Status Panggilan", width: 20, align: "center" },
      ],
      allWarningLetters.map((wl) => {
        const st = studentMap.get(wl.studentId);
        return {
          NomorSurat: wl.nomorSurat,
          Tanggal: wl.tanggalTerbit,
          NIS: st?.nis || "-",
          NamaSiswa: st?.namaLengkap || "-",
          Tingkat: `SP ${wl.tingkatSp}`,
          Poin: wl.totalPoinSaatSp,
          StatusPanggilan: wl.statusPanggilan,
        };
      }),
      { theme: "obsidian" }
    );

    pushTableSheet(
      "Konseling BK",
      "Riwayat Layanan Konseling BK",
      [
        { key: "Tanggal", header: "Tanggal", width: 14, align: "center" },
        { key: "NIS", header: "NIS", width: 14, align: "center", numFmt: "@" },
        { key: "NamaSiswa", header: "Nama Siswa", minWidth: 24 },
        { key: "Kategori", header: "Kategori", width: 18 },
        { key: "Layanan", header: "Jenis Layanan", width: 20 },
        { key: "Kerahasiaan", header: "Kerahasiaan", width: 14, align: "center" },
        { key: "Status", header: "Status Kasus", width: 18, align: "center" },
      ],
      allCounseling.map((cs) => {
        const st = studentMap.get(cs.studentId);
        return {
          Tanggal: cs.tanggal,
          NIS: st?.nis || "-",
          NamaSiswa: st?.namaLengkap || "-",
          Kategori: cs.kategori,
          Layanan: cs.jenisLayanan,
          Kerahasiaan: cs.tingkatKerahasiaan,
          Status: cs.statusKasus,
        };
      }),
      { theme: "royal" }
    );

    pushTableSheet(
      "Dispensasi & Home Visit",
      "Arsip Surat Dispensasi & Laporan Kunjungan Rumah",
      [
        { key: "Jenis", header: "Jenis Dokumen", width: 18, align: "center" },
        { key: "Tanggal", header: "Tanggal", width: 14, align: "center" },
        { key: "NIS", header: "NIS", width: 14, align: "center", numFmt: "@" },
        { key: "NamaSiswa", header: "Nama Siswa", minWidth: 24 },
        { key: "Status", header: "Status", width: 16, align: "center" },
        { key: "Keterangan", header: "Keperluan / Tujuan", minWidth: 28 },
      ],
      [
        ...allDispensations.map((d) => {
          const st = studentMap.get(d.studentId);
          return {
            Jenis: "Dispensasi",
            Tanggal: d.tanggal,
            NIS: st?.nis || "-",
            NamaSiswa: st?.namaLengkap || "-",
            Status: d.statusDispensasi,
            Keterangan: `${d.nomorSurat} — ${d.keperluan}`,
          };
        }),
        ...allHomeVisits.map((hv) => {
          const st = studentMap.get(hv.studentId);
          return {
            Jenis: "Home Visit",
            Tanggal: hv.tanggal,
            NIS: st?.nis || "-",
            NamaSiswa: st?.namaLengkap || "-",
            Status: hv.statusKunjungan,
            Keterangan: hv.tujuanKunjungan || "-",
          };
        }),
      ],
      { theme: "royal" }
    );

    pushTableSheet(
      "Catatan E-Rapor",
      "Catatan Wali Kelas, Ekstrakurikuler & Status E-Rapor",
      [
        { key: "Periode", header: "Periode", width: 18, align: "center" },
        { key: "NIS", header: "NIS", width: 14, align: "center", numFmt: "@" },
        { key: "NamaSiswa", header: "Nama Siswa", minWidth: 24 },
        { key: "Kelas", header: "Kelas", width: 12, align: "center" },
        { key: "StatusRapor", header: "Status Rapor", width: 16, align: "center" },
        { key: "Ekskul", header: "Ekstrakurikuler", minWidth: 22 },
        { key: "Catatan", header: "Catatan Wali Kelas", minWidth: 32 },
      ],
      allReportNotes.map((rn) => {
        const st = studentMap.get(rn.studentId);
        const moduleEkskuls =
          approvedEkskulsByStudentPeriode.get(`${rn.studentId}::${rn.periode}`) ||
          [];
        const ekskulSummary =
          moduleEkskuls.length > 0
            ? moduleEkskuls.join(", ")
            : rn.ekskulNama || "-";
        return {
          Periode: rn.periode,
          NIS: st?.nis || "-",
          NamaSiswa: st?.namaLengkap || "-",
          Kelas: st?.kelas || "-",
          StatusRapor: rn.statusRapor,
          Ekskul: ekskulSummary,
          Catatan: rn.catatanWaliKelas || "-",
        };
      }),
      { theme: "emerald" }
    );

    pushTableSheet(
      "Master Ekstrakurikuler",
      "Daftar Master Kegiatan Ekstrakurikuler Sekolah",
      [
        { key: "Nama", header: "Nama Ekskul", minWidth: 22 },
        { key: "Kategori", header: "Kategori", minWidth: 20 },
        { key: "Pembina", header: "Pembina", minWidth: 22 },
        { key: "Jadwal", header: "Jadwal", minWidth: 24 },
        { key: "Lokasi", header: "Lokasi", minWidth: 20 },
        { key: "Kuota", header: "Kuota", width: 12, align: "center" },
        { key: "Pendaftaran", header: "Pendaftaran", width: 14, align: "center" },
        { key: "Status", header: "Status", width: 12, align: "center" },
      ],
      allExtracurriculars.map((ex) => ({
        Nama: ex.nama,
        Kategori: ex.kategori,
        Pembina: ex.pembinaNama || "-",
        Jadwal: ex.jadwal || "-",
        Lokasi: ex.lokasi || "-",
        Kuota: ex.kuota ?? "Tanpa Batas",
        Pendaftaran: ex.isOpenRegistration ? "Dibuka" : "Ditutup",
        Status: ex.isActive ? "Aktif" : "Diarsipkan",
      })),
      { theme: "emerald" }
    );

    pushTableSheet(
      "Keanggotaan Ekskul",
      "Data Keanggotaan & Nilai Ekstrakurikuler Siswa",
      [
        { key: "Periode", header: "Periode", width: 18, align: "center" },
        { key: "NIS", header: "NIS", width: 14, align: "center", numFmt: "@" },
        { key: "NamaSiswa", header: "Nama Siswa", minWidth: 24 },
        { key: "Kelas", header: "Kelas", width: 12, align: "center" },
        { key: "Ekskul", header: "Ekstrakurikuler", minWidth: 20 },
        { key: "Status", header: "Status", width: 14, align: "center" },
        { key: "Predikat", header: "Predikat", width: 14, align: "center" },
        { key: "NilaiAngka", header: "Nilai Angka", width: 12, align: "center" },
        { key: "Keterangan", header: "Keterangan Rapor", minWidth: 32 },
        { key: "DinilaiOleh", header: "Dinilai Oleh", minWidth: 20 },
      ],
      allEkskulEnrollments.map((enr) => {
        const st = studentMap.get(enr.studentId);
        const ex = ekskulById.get(enr.extracurricularId);
        return {
          Periode: enr.periode,
          NIS: st?.nis || "-",
          NamaSiswa: st?.namaLengkap || "-",
          Kelas: st?.kelas || "-",
          Ekskul: ex?.nama || "-",
          Status: enr.status,
          Predikat: enr.nilaiPredikat || "-",
          NilaiAngka: enr.nilaiAngka ?? "-",
          Keterangan: enr.keterangan || "-",
          DinilaiOleh: enr.dinilaiOleh || "-",
        };
      }),
      { theme: "emerald" }
    );

    pushTableSheet(
      "KKM Kurikulum",
      "Konfigurasi KKM, Batas Predikat & Capaian Kompetensi",
      [
        { key: "Mapel", header: "Mata Pelajaran", minWidth: 24 },
        { key: "Tingkat", header: "Tingkat", width: 12, align: "center" },
        { key: "KKM", header: "KKM", width: 10, align: "center" },
        { key: "Capaian", header: "Capaian Kompetensi", minWidth: 36 },
      ],
      allCurriculum.map((c) => {
        if (c.mapel === PREDICATE_CONFIG_KEY) {
          const t = parsePredicateThresholds(c.capaianKompetensi);
          return {
            Mapel: "Standar Batas Predikat Sekolah",
            Tingkat: c.tingkat,
            KKM: "-",
            Capaian: `A minimal ${t.minA}, B minimal ${t.minB}, C minimal ${t.minC}, D di bawah ${t.minC}`,
          };
        }
        return {
          Mapel: c.mapel === DEFAULT_KKM_KEY ? "KKM Default Sekolah" : c.mapel,
          Tingkat: c.tingkat,
          KKM: c.kkm,
          Capaian: c.capaianKompetensi || "-",
        };
      }),
      { theme: "emerald" }
    );

    pushTableSheet(
      "Katalog Buku",
      "Katalog Koleksi Buku dan E-Book Perpustakaan Digital",
      [
        { key: "KodeBuku", header: "Kode Buku", width: 16, align: "center", numFmt: "@" },
        { key: "ISBN", header: "ISBN", width: 18, align: "center", numFmt: "@" },
        { key: "Judul", header: "Judul Buku", minWidth: 30 },
        { key: "Penulis", header: "Penulis", minWidth: 22 },
        { key: "Kategori", header: "Kategori", width: 15, align: "center" },
        { key: "Jenis", header: "Jenis", width: 12, align: "center" },
        { key: "Rak", header: "Lokasi Rak", width: 14, align: "center" },
        { key: "StokTotal", header: "Stok Total", width: 12, align: "center" },
        { key: "StokTersedia", header: "Tersedia", width: 12, align: "center" },
        { key: "Status", header: "Status", width: 14, align: "center" },
      ],
      allLibraryBooks.map((book) => ({
        KodeBuku: book.kodeBuku,
        ISBN: book.isbn || "-",
        Judul: book.judul,
        Penulis: book.penulis,
        Kategori: book.kategori,
        Jenis: book.jenisBuku,
        Rak: book.lokasiRak || "-",
        StokTotal: book.stokTotal,
        StokTersedia: book.stokTersedia,
        Status: book.status,
      })),
      { theme: "emerald" }
    );

    pushTableSheet(
      "Peminjaman Buku",
      "Riwayat Sirkulasi Peminjaman dan Denda Perpustakaan",
      [
        { key: "KodePinjam", header: "Kode Pinjam", width: 18, align: "center", numFmt: "@" },
        { key: "KodeBuku", header: "Kode Buku", width: 15, align: "center", numFmt: "@" },
        { key: "JudulBuku", header: "Judul Buku", minWidth: 28 },
        { key: "Peminjam", header: "Nama Peminjam", minWidth: 24 },
        { key: "Tipe", header: "Kategori", width: 12, align: "center" },
        { key: "Identitas", header: "NIS atau NIP", width: 16, align: "center", numFmt: "@" },
        { key: "TanggalPinjam", header: "Tgl Pinjam", width: 14, align: "center" },
        { key: "JatuhTempo", header: "Jatuh Tempo", width: 14, align: "center" },
        { key: "TanggalKembali", header: "Tgl Kembali", width: 14, align: "center" },
        { key: "Status", header: "Status", width: 15, align: "center" },
        { key: "Denda", header: "Denda", width: 14, align: "right" },
        { key: "StatusDenda", header: "Status Denda", width: 15, align: "center" },
      ],
      allLibraryLoans.map((loan) => {
        const book = libraryBookById.get(loan.bookId);
        const baseStatus = loan.status as LibraryLoanStatus;
        const effectiveStatus = computeEffectiveLoanStatus(
          baseStatus,
          loan.tanggalJatuhTempo,
          todayWib
        );
        const isActive = baseStatus === "Dipinjam" || baseStatus === "Terlambat";
        const liveFine = isActive
          ? calculateLoanFine(
              loan.tanggalJatuhTempo,
              todayWib,
              librarySettingsData.dendaPerHari
            )
          : { dendaNominal: loan.dendaNominal };
        const shownFine =
          loan.dendaNominal > 0 ? loan.dendaNominal : liveFine.dendaNominal;
        const shownFineStatus =
          loan.dendaNominal === 0 && liveFine.dendaNominal > 0
            ? "Estimasi Berjalan"
            : loan.statusDenda;

        return {
          KodePinjam: loan.kodePeminjaman,
          KodeBuku: book?.kodeBuku || "-",
          JudulBuku: book?.judul || "-",
          Peminjam: loan.borrowerName,
          Tipe: loan.borrowerType,
          Identitas: loan.borrowerIdentity,
          TanggalPinjam: loan.tanggalPinjam,
          JatuhTempo: loan.tanggalJatuhTempo,
          TanggalKembali: loan.tanggalKembali || "-",
          Status: effectiveStatus,
          Denda: shownFine,
          StatusDenda: shownFineStatus,
        };
      }),
      { theme: "emerald", landscape: true }
    );

    pushTableSheet(
      "Aturan Perpustakaan",
      "Konfigurasi Aturan Peminjaman dan Denda Perpustakaan",
      [
        { key: "Parameter", header: "Parameter", minWidth: 32 },
        { key: "Nilai", header: "Nilai Berlaku", width: 22, align: "center" },
      ],
      [
        {
          Parameter: "Denda Keterlambatan per Hari",
          Nilai: formatRupiah(librarySettingsData.dendaPerHari),
        },
        {
          Parameter: "Durasi Pinjam Baku (Hari)",
          Nilai: `${librarySettingsData.lamaPinjamMaksHari} hari`,
        },
        {
          Parameter: "Maksimal Buku Aktif per Peminjam",
          Nilai: `${librarySettingsData.maksBukuPerPeminjam} buku`,
        },
        {
          Parameter: "Denda Penggantian Buku Hilang",
          Nilai: formatRupiah(librarySettingsData.dendaBukuHilang),
        },
        {
          Parameter: "Terakhir Diperbarui Oleh",
          Nilai: librarySettingsData.updatedBy || "Pengaturan Baku Sekolah",
        },
      ],
      { theme: "emerald" }
    );

    pushTableSheet(
      "Materi LMS",
      "Cadangan Materi Pembelajaran Daring (LMS)",
      [
        { key: "Periode", header: "Periode", width: 18, align: "center" },
        { key: "Kelas", header: "Kelas", width: 12, align: "center" },
        { key: "Mapel", header: "Mata Pelajaran", minWidth: 22 },
        { key: "Judul", header: "Judul Materi", minWidth: 28 },
        { key: "Tipe", header: "Tipe", width: 13, align: "center" },
        { key: "Guru", header: "Guru Pengampu", minWidth: 22 },
        { key: "Status", header: "Status Publikasi", width: 16, align: "center" },
      ],
      allLmsMaterials.map((m) => ({
        Periode: m.periode,
        Kelas: m.kelas,
        Mapel: m.mapel,
        Judul: sanitizeExcelCell(m.judul),
        Tipe: m.tipeMateri,
        Guru: sanitizeExcelCell(m.teacherName),
        Status: m.isPublished ? "Dipublikasikan" : "Draf",
      })),
      { theme: "navy" }
    );

    pushTableSheet(
      "Tugas LMS",
      "Cadangan Daftar Penugasan Daring (LMS)",
      [
        { key: "Periode", header: "Periode", width: 18, align: "center" },
        { key: "Kelas", header: "Kelas", width: 12, align: "center" },
        { key: "Mapel", header: "Mata Pelajaran", minWidth: 22 },
        { key: "Judul", header: "Judul Tugas", minWidth: 28 },
        { key: "Guru", header: "Guru Pengampu", minWidth: 22 },
        { key: "Tenggat", header: "Tenggat WIB", width: 26, align: "center" },
        { key: "SkorMaks", header: "Skor Maks", width: 12, align: "center" },
        { key: "Status", header: "Status", width: 13, align: "center" },
      ],
      allLmsAssignments.map((a) => ({
        Periode: a.periode,
        Kelas: a.kelas,
        Mapel: a.mapel,
        Judul: sanitizeExcelCell(a.judul),
        Guru: sanitizeExcelCell(a.teacherName),
        Tenggat: formatWibDateTime(a.batasWaktu),
        SkorMaks: a.skorMaksimal,
        Status: a.status,
      })),
      { theme: "navy" }
    );

    pushTableSheet(
      "Pengumpulan Tugas",
      "Cadangan Pengumpulan dan Nilai Tugas LMS Siswa",
      [
        { key: "Tugas", header: "Judul Tugas", minWidth: 26 },
        { key: "Kelas", header: "Kelas", width: 12, align: "center" },
        { key: "Mapel", header: "Mata Pelajaran", minWidth: 20 },
        { key: "NIS", header: "NIS", width: 14, align: "center", numFmt: "@" },
        { key: "NamaSiswa", header: "Nama Siswa", minWidth: 24 },
        { key: "WaktuKumpul", header: "Waktu Kumpul", width: 24, align: "center" },
        { key: "Status", header: "Status", width: 16, align: "center" },
        { key: "Nilai", header: "Nilai", width: 12, align: "center", semanticStyle: scoreCellStyle },
        { key: "UmpanBalik", header: "Umpan Balik", minWidth: 24, wrapText: true },
      ],
      allLmsSubmissions.map((sub) => {
        const asg = lmsAssignmentById.get(sub.assignmentId);
        const st = studentMap.get(sub.studentId);
        return {
          Tugas: sanitizeExcelCell(asg?.judul || sub.assignmentId),
          Kelas: asg?.kelas || st?.kelas || "-",
          Mapel: asg?.mapel || "-",
          NIS: st?.nis || "-",
          NamaSiswa: sanitizeExcelCell(st?.namaLengkap || "-"),
          WaktuKumpul: formatWibDateTime(sub.submittedAt),
          Status: sub.status,
          Nilai: typeof sub.nilai === "number" ? sub.nilai : "-",
          UmpanBalik: sanitizeExcelCell(sub.umpanBalik),
        };
      }),
      { theme: "navy", landscape: true }
    );

    pushTableSheet(
      "Mading Sekolah",
      "Cadangan Papan Mading dan Informasi Sekolah",
      [
        { key: "Judul", header: "Judul Informasi", minWidth: 30 },
        { key: "Kategori", header: "Kategori", width: 22, align: "center" },
        { key: "Status", header: "Status", width: 18, align: "center" },
        { key: "Disematkan", header: "Disematkan", width: 12, align: "center" },
        { key: "Penulis", header: "Penulis", minWidth: 22 },
        { key: "TanggalAgenda", header: "Tanggal Agenda", width: 16, align: "center" },
        { key: "LokasiAgenda", header: "Lokasi Agenda", minWidth: 20 },
        { key: "WaktuTerbit", header: "Waktu Terbit", width: 24, align: "center" },
        { key: "DimoderasiOleh", header: "Dimoderasi Oleh", minWidth: 20 },
        { key: "CatatanModerasi", header: "Catatan Moderasi", minWidth: 26, wrapText: true },
        { key: "TerakhirDisiarkan", header: "Terakhir Disiarkan WA", width: 24, align: "center" },
        { key: "Ringkasan", header: "Ringkasan", minWidth: 34, wrapText: true },
        { key: "IsiLengkap", header: "Isi Lengkap", minWidth: 46, wrapText: true },
      ],
      allMadingPosts.map((m) => ({
        Judul: sanitizeExcelCell(m.judul),
        Kategori: m.kategori,
        Status: m.status,
        Disematkan: m.isPinned ? "Ya" : "Tidak",
        Penulis: sanitizeExcelCell(m.authorName),
        TanggalAgenda: m.tanggalAgenda || "-",
        LokasiAgenda: sanitizeExcelCell(m.lokasiAgenda || "-"),
        WaktuTerbit: m.publishedAt ? formatWibDateTime(m.publishedAt) : "-",
        DimoderasiOleh: sanitizeExcelCell(m.moderatedBy || "-"),
        CatatanModerasi: sanitizeExcelCell(m.catatanModerasi || "-"),
        TerakhirDisiarkan: m.broadcastedAt ? formatWibDateTime(m.broadcastedAt) : "-",
        Ringkasan: sanitizeExcelCell(m.ringkasan),
        IsiLengkap: sanitizeExcelCell(m.konten),
      })),
      { theme: "navy", landscape: true }
    );

    pushTableSheet(
      "Periode Evaluasi Guru",
      "Daftar Periode Evaluasi Pengajaran Guru",
      [
        { key: "NamaPeriode", header: "Nama Periode", minWidth: 28 },
        { key: "PeriodeAkademik", header: "Periode Akademik", width: 18, align: "center" },
        { key: "TanggalMulai", header: "Tanggal Mulai", width: 14, align: "center" },
        { key: "TanggalSelesai", header: "Tanggal Selesai", width: 14, align: "center" },
        { key: "StatusJadwal", header: "Status Jadwal", width: 16, align: "center" },
        { key: "TotalRespons", header: "Respons Masuk", width: 14, align: "center" },
        { key: "Partisipasi", header: "Partisipasi", width: 14, align: "center" },
      ],
      evalBackup.periods.map((p) => ({
        NamaPeriode: sanitizeExcelCell(p.namaPeriode),
        PeriodeAkademik: p.periodeAkademik,
        TanggalMulai: p.tanggalMulai,
        TanggalSelesai: p.tanggalSelesai,
        StatusJadwal: p.statusJadwal,
        TotalRespons: p.totalResponses,
        Partisipasi: `${p.participationRate}%`,
      })),
      { theme: "royal" }
    );

    pushTableSheet(
      "Rekap Evaluasi Guru",
      "Rekapitulasi Evaluasi Pengajaran Guru (Terlindungi Privasi Anonim)",
      [
        { key: "Periode", header: "Periode Evaluasi", minWidth: 26 },
        { key: "PeriodeAkademik", header: "Periode Akademik", width: 18, align: "center" },
        { key: "NIP", header: "NIP", width: 18, align: "center", numFmt: "@" },
        { key: "NamaGuru", header: "Nama Guru", minWidth: 26 },
        { key: "Mapel", header: "Mata Pelajaran", minWidth: 22, wrapText: true },
        { key: "Responden", header: "Responden", width: 12, align: "center" },
        { key: "StatusPrivasi", header: "Status Privasi", minWidth: 26 },
        { key: "RataRata", header: "Skor Akhir", width: 14, align: "center" },
        { key: "Predikat", header: "Predikat", width: 16, align: "center" },
      ],
      evalBackup.teacherSummaries.map((row) => ({
        Periode: sanitizeExcelCell(row.periode),
        PeriodeAkademik: row.periodeAkademik,
        NIP: row.nip,
        NamaGuru: sanitizeExcelCell(row.namaGuru),
        Mapel: sanitizeExcelCell(row.mapel),
        Responden: row.responden,
        StatusPrivasi: row.statusPrivasi,
        RataRata: row.rataRataSkor,
        Predikat: row.predikat,
      })),
      { theme: "royal", landscape: true }
    );

    pushTableSheet(
      "Riwayat WhatsApp",
      "Cadangan Riwayat Pengiriman Notifikasi WhatsApp",
      [
        { key: "Waktu", header: "Waktu Dibuat", width: 24, align: "center" },
        { key: "WaktuKirim", header: "Waktu Terkirim", width: 24, align: "center" },
        { key: "Kategori", header: "Kategori", width: 22, align: "center" },
        { key: "NamaSiswa", header: "Nama Siswa", minWidth: 22 },
        { key: "Kelas", header: "Kelas", width: 12, align: "center" },
        { key: "Penerima", header: "Nama Penerima", minWidth: 20 },
        { key: "NomorWa", header: "Nomor WhatsApp", width: 20, align: "center", numFmt: "@" },
        { key: "Status", header: "Status", width: 14, align: "center" },
        { key: "Pesan", header: "Isi Pesan", minWidth: 40, wrapText: true },
        { key: "Respon", header: "Keterangan Layanan", minWidth: 28, wrapText: true },
      ],
      allWhatsappLogs.map((log) => {
        const st = log.studentId ? studentMap.get(log.studentId) : null;
        return {
          Waktu: formatWibDateTime(log.createdAt),
          WaktuKirim: log.sentAt ? formatWibDateTime(log.sentAt) : "-",
          Kategori: log.kategori,
          NamaSiswa: sanitizeExcelCell(st?.namaLengkap || "-"),
          Kelas: st?.kelas || "-",
          Penerima: sanitizeExcelCell(log.recipientName),
          NomorWa: formatPhoneDisplay(log.recipientPhone),
          Status: log.status,
          Pesan: sanitizeExcelCell(log.pesan),
          Respon: sanitizeExcelCell(log.providerResponse || "-"),
        };
      }),
      { theme: "emerald", landscape: true }
    );

    pushTableSheet(
      "Konfirmasi Orang Tua",
      "Cadangan Konfirmasi Pantauan Orang Tua Siswa",
      [
        { key: "WaktuKonfirmasi", header: "Waktu Konfirmasi", width: 24, align: "center" },
        { key: "NIS", header: "NIS", width: 14, align: "center", numFmt: "@" },
        { key: "NamaSiswa", header: "Nama Siswa", minWidth: 24 },
        { key: "Kelas", header: "Kelas", width: 12, align: "center" },
        { key: "JenisRujukan", header: "Jenis Rujukan", width: 24, align: "center" },
        { key: "DikonfirmasiOleh", header: "Dikonfirmasi Oleh", minWidth: 22 },
        { key: "CatatanOrangTua", header: "Catatan Orang Tua", minWidth: 36, wrapText: true },
      ],
      allParentAcknowledgements.map((ack) => {
        const st = studentMap.get(ack.studentId);
        const typeLabel =
          PARENT_ACK_TYPE_LABELS[ack.referenceType as ParentAckReferenceType] ||
          ack.referenceType;
        return {
          WaktuKonfirmasi: formatWibDateTime(ack.acknowledgedAt),
          NIS: st?.nis || "-",
          NamaSiswa: sanitizeExcelCell(st?.namaLengkap || "-"),
          Kelas: st?.kelas || "-",
          JenisRujukan: typeLabel,
          DikonfirmasiOleh: sanitizeExcelCell(ack.acknowledgedByName),
          CatatanOrangTua: sanitizeExcelCell(ack.catatanOrangTua || "-"),
        };
      }),
      { theme: "navy", landscape: true }
    );

    pushTableSheet(
      "Riwayat Aktivitas",
      "Log Audit Aktivitas Sistem SIMESA",
      [
        { key: "Waktu", header: "Waktu", width: 22, align: "center" },
        { key: "User", header: "Pengguna", minWidth: 22 },
        { key: "Role", header: "Peran", width: 16, align: "center" },
        { key: "Aksi", header: "Aksi", width: 12, align: "center" },
        { key: "Modul", header: "Modul", width: 18, align: "center" },
        { key: "Deskripsi", header: "Deskripsi", minWidth: 36 },
      ],
      allAuditLogs.slice(0, 2000).map((log) => ({
        Waktu: log.createdAt,
        User: log.userName,
        Role: log.userRole,
        Aksi: log.action,
        Modul: log.module,
        Deskripsi: log.description,
      }))
    );

    // Generate styled workbook buffer
    const arrayBuf = await buildStyledWorkbookBuffer(sheets);
    const buf = Buffer.from(arrayBuf);

    await logActivity({
      userId: authCtx.session.user.id,
      userName: authCtx.session.user.name || "Administrator",
      userRole: authCtx.primaryRole.toLowerCase(),
      action: "EXPORT",
      module: "SISTEM",
      targetId: "export_all",
      targetName: `Backup Excel ${backupDate}`,
      description: `Mengekspor cadangan penuh seluruh data operasional SIMESA (${sheets.length} lembar Excel)`,
      details: { sheetCount: sheets.length, backupDate },
      ipAddress: getRequestIp(authCtx.reqHeaders),
    });

    return new NextResponse(buf, {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="Export_Seluruh_Data_${getTodayWIB()}.xlsx"`,
      },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Gagal export data";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
