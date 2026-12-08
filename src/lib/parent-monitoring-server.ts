import { db } from "@/db";
import {
  academicYears,
  attendance,
  classes,
  curriculumTargets,
  extracurricularEnrollments,
  extracurriculars,
  parentAcknowledgements,
  studentReportNotes,
  students,
  teachers,
  whatsappLogs,
} from "@/db/schema";
import { and, desc, eq } from "drizzle-orm";
import { DEFAULT_PERIODE, getTodayWIB } from "@/lib/utils";
import { buildStudentScoreTranscript } from "@/lib/spk";
import { getStudentDisciplinaryProfile } from "@/lib/violations-server";
import { getStudentCounselingProfile } from "@/lib/counseling-server";
import { ensureExtracurricularTables } from "@/lib/ekskul-db";
import { ensureParentAcknowledgementsTable } from "@/lib/parent-monitoring-db";
import { getHomeroomClassesForUser, type RequestAuthContext } from "@/lib/rbac-server";
import { normalizeIndonesiaPhone } from "@/lib/whatsapp";
import {
  HOMEROOM_ATTENDANCE_MAPEL,
  formatAttendanceMapelLabel,
} from "@/lib/attendance-access";
import {
  buildDailyAttendanceTrend,
  buildParentAlerts,
  buildParentAttendanceAckKey,
  computeTodayAttendanceStatus,
  filterPublicCounselingForParents,
  type ParentAckReferenceType,
  type ParentAttendanceRecordItem,
  type ParentMonitoringReport,
  type ParentSubjectAttendanceItem,
  type ParentSubjectGradeItem,
} from "@/lib/parent-monitoring";

const DEFAULT_KKM = 75;

function parseTingkatFromKelas(kelas: string): string {
  const clean = (kelas || "")
    .trim()
    .toUpperCase()
    .replace(/^KELAS\s+/, "");
  if (clean.startsWith("XII") || clean.startsWith("12")) return "XII";
  if (clean.startsWith("XI") || clean.startsWith("11")) return "XI";
  if (clean.startsWith("X") || clean.startsWith("10")) return "X";
  return "Semua";
}

/**
 * Memeriksa apakah staf (ADMIN, SUPERADMIN, KEPALA_SEKOLAH, atau WALI_KELAS dari kelas siswa)
 * diizinkan melihat pratinjau halaman Pantauan Orang Tua milik siswa tertentu.
 */
export async function canStaffPreviewStudentMonitoring(
  authCtx: RequestAuthContext,
  studentKelas: string
): Promise<boolean> {
  if (
    authCtx.access.isSuperAdmin ||
    authCtx.access.isAdmin ||
    authCtx.access.isExecutiveReadOnly
  ) {
    return true;
  }

  const homeroomClasses = await getHomeroomClassesForUser(authCtx.userId);
  return homeroomClasses.some(
    (k) => k.trim().toLowerCase() === studentKelas.trim().toLowerCase()
  );
}

/**
 * Mengagregasi seluruh data Pantauan Orang Tua secara aman untuk satu siswa.
 * Menjamin data konseling BK dengan tingkatKerahasiaan === "Rahasia" TIDAK PERNAH disertakan.
 */
export async function getParentMonitoringReport(
  studentId: string
): Promise<ParentMonitoringReport | null> {
  await Promise.all([
    ensureParentAcknowledgementsTable(),
    ensureExtracurricularTables(),
  ]);

  const [student] = await db
    .select()
    .from(students)
    .where(eq(students.id, studentId))
    .limit(1);

  if (!student) return null;

  const [activeYear] = await db
    .select()
    .from(academicYears)
    .where(eq(academicYears.isActive, true))
    .limit(1);

  const periodeKey = activeYear
    ? `${activeYear.tahunAjaran}-${activeYear.semester}`
    : DEFAULT_PERIODE;
  const periodeDisplay = activeYear
    ? `${activeYear.tahunAjaran} Semester ${activeYear.semester}`
    : DEFAULT_PERIODE.replace("-", " Semester ");
  const tanggalHariIni = getTodayWIB();

  const [
    classRow,
    allTeachers,
    attendanceRows,
    transcript,
    kkmRows,
    disciplineProfile,
    counselingProfile,
    reportNoteRows,
    ekskulRows,
    waLogRows,
    ackRows,
  ] = await Promise.all([
    db
      .select()
      .from(classes)
      .where(eq(classes.namaKelas, student.kelas))
      .limit(1)
      .then((r) => r[0] || null),
    db.select().from(teachers).all(),
    db
      .select()
      .from(attendance)
      .where(
        and(
          eq(attendance.studentId, student.id),
          eq(attendance.periode, periodeKey)
        )
      )
      .orderBy(desc(attendance.tanggal))
      .all(),
    buildStudentScoreTranscript(student, { allowUnpublishedSpk: false }),
    db.select().from(curriculumTargets).all(),
    getStudentDisciplinaryProfile(student.id),
    // Selalu canViewConfidential = false untuk orang tua!
    getStudentCounselingProfile(student.id, false),
    db
      .select()
      .from(studentReportNotes)
      .where(
        and(
          eq(studentReportNotes.studentId, student.id),
          eq(studentReportNotes.periode, periodeKey)
        )
      )
      .limit(1),
    db
      .select({
        id: extracurricularEnrollments.id,
        nama: extracurriculars.nama,
        kategori: extracurriculars.kategori,
        jadwal: extracurriculars.jadwal,
        pembinaNama: extracurriculars.pembinaNama,
        nilaiPredikat: extracurricularEnrollments.nilaiPredikat,
        keterangan: extracurricularEnrollments.keterangan,
      })
      .from(extracurricularEnrollments)
      .innerJoin(
        extracurriculars,
        eq(extracurricularEnrollments.extracurricularId, extracurriculars.id)
      )
      .where(
        and(
          eq(extracurricularEnrollments.studentId, student.id),
          eq(extracurricularEnrollments.periode, periodeKey),
          eq(extracurricularEnrollments.status, "Disetujui"),
          eq(extracurriculars.isActive, true)
        )
      )
      .all(),
    db
      .select({
        id: whatsappLogs.id,
        recipientName: whatsappLogs.recipientName,
        recipientPhone: whatsappLogs.recipientPhone,
        kategori: whatsappLogs.kategori,
        pesan: whatsappLogs.pesan,
        status: whatsappLogs.status,
        createdAt: whatsappLogs.createdAt,
        sentAt: whatsappLogs.sentAt,
      })
      .from(whatsappLogs)
      .where(eq(whatsappLogs.studentId, student.id))
      .orderBy(desc(whatsappLogs.createdAt))
      .limit(20)
      .all()
      .catch(() => []),
    db
      .select()
      .from(parentAcknowledgements)
      .where(eq(parentAcknowledgements.studentId, student.id))
      .orderBy(desc(parentAcknowledgements.acknowledgedAt))
      .all(),
  ]);

  // 1. Wali Kelas
  const waliNama = classRow?.waliKelas || "Belum ditetapkan";
  const matchedWali = allTeachers.find(
    (t) => t.namaLengkap.trim().toLowerCase() === waliNama.trim().toLowerCase()
  );

  // 2. Kehadiran (selaras dengan label & hitungan persentase presensi siswa)
  const riwayatKehadiran: ParentAttendanceRecordItem[] = attendanceRows.map(
    (r) => ({
      id: r.id,
      ackKey: buildParentAttendanceAckKey(periodeKey, r.tanggal, r.mapel),
      tanggal: r.tanggal,
      mapel: formatAttendanceMapelLabel(r.mapel),
      status: r.status as ParentAttendanceRecordItem["status"],
      catatan: null,
    })
  );

  const sesiHariIni = riwayatKehadiran.filter(
    (r) => r.tanggal === tanggalHariIni
  );
  const statusHariIni = computeTodayAttendanceStatus(sesiHariIni);

  // Konsisten dengan /siswa/absensi dan SPK: persentase semester dihitung dari sesi mapel utama
  // (Absen Pagi Wali Kelas / "Umum" tetap tampil di sesiHariIni dan riwayat, namun tidak menggandakan pembagi)
  const subjectRawRows = attendanceRows.filter(
    (r) => (r.mapel || "").trim() !== HOMEROOM_ATTENDANCE_MAPEL
  );
  const subjectKehadiran: ParentAttendanceRecordItem[] = subjectRawRows.map(
    (r) => ({
      id: r.id,
      ackKey: buildParentAttendanceAckKey(periodeKey, r.tanggal, r.mapel),
      tanggal: r.tanggal,
      mapel: formatAttendanceMapelLabel(r.mapel),
      status: r.status as ParentAttendanceRecordItem["status"],
      catatan: null,
    })
  );

  const totalHadir = subjectKehadiran.filter((r) => r.status === "Hadir").length;
  const totalIzin = subjectKehadiran.filter((r) => r.status === "Izin").length;
  const totalSakit = subjectKehadiran.filter((r) => r.status === "Sakit").length;
  const totalAlfa = subjectKehadiran.filter((r) => r.status === "Alfa").length;
  const totalSesi = subjectKehadiran.length;
  const persentaseSemester =
    totalSesi > 0 ? Math.round((totalHadir / totalSesi) * 100) : 0;

  const mapelAttMap = new Map<
    string,
    { hadir: number; izin: number; sakit: number; alfa: number }
  >();
  for (const r of subjectKehadiran) {
    const entry = mapelAttMap.get(r.mapel) || {
      hadir: 0,
      izin: 0,
      sakit: 0,
      alfa: 0,
    };
    if (r.status === "Hadir") entry.hadir++;
    else if (r.status === "Izin") entry.izin++;
    else if (r.status === "Sakit") entry.sakit++;
    else if (r.status === "Alfa") entry.alfa++;
    mapelAttMap.set(r.mapel, entry);
  }
  const perMapel: ParentSubjectAttendanceItem[] = Array.from(
    mapelAttMap.entries()
  )
    .map(([mapel, c]) => {
      const total = c.hadir + c.izin + c.sakit + c.alfa;
      return {
        mapel,
        ...c,
        total,
        persentase: total > 0 ? Math.round((c.hadir / total) * 100) : 0,
      };
    })
    .sort((a, b) => a.mapel.localeCompare(b.mapel));

  const trenHarian = buildDailyAttendanceTrend(subjectKehadiran);

  // 3. Nilai Akademik vs KKM
  const tingkatKelas = classRow?.tingkat || parseTingkatFromKelas(student.kelas);
  const defaultKkmRow = kkmRows.find(
    (k) =>
      k.mapel.toUpperCase() === "__DEFAULT__" ||
      k.mapel.toUpperCase() === "DEFAULT"
  );
  const kkmDefault = defaultKkmRow?.kkm || DEFAULT_KKM;

  const resolveKkm = (namaMapel: string): number => {
    const exactTingkat = kkmRows.find(
      (k) =>
        k.mapel.toLowerCase() === namaMapel.toLowerCase() &&
        k.tingkat.toLowerCase() === tingkatKelas.toLowerCase()
    );
    if (exactTingkat) return exactTingkat.kkm;
    const general = kkmRows.find(
      (k) =>
        k.mapel.toLowerCase() === namaMapel.toLowerCase() &&
        k.tingkat.toLowerCase() === "semua"
    );
    return general?.kkm ?? kkmDefault;
  };

  const daftarNilai: ParentSubjectGradeItem[] = transcript.subjectsTranscript
    .filter((s) => !s.isHomeroom)
    .map((s) => {
      const nilaiAkhir = s.akademik?.nilaiAkhir ?? null;
      const kkm = resolveKkm(s.namaMapel);
      const statusKkm: ParentSubjectGradeItem["statusKkm"] =
        nilaiAkhir === null
          ? "Belum Dinilai"
          : nilaiAkhir >= kkm
            ? "Tuntas"
            : "Perlu Pendampingan";
      return {
        namaMapel: s.namaMapel,
        guruPengampu: s.guruPengampu || "Guru Pengampu",
        nilaiAkhir,
        kkm,
        statusKkm,
        komponen: s.akademik?.komponen || {},
        persentaseKehadiran: s.kehadiran.persentase,
      };
    });

  const gradedSubjects = daftarNilai.filter((d) => d.nilaiAkhir !== null);
  const rataRataNilai =
    gradedSubjects.length > 0
      ? Number(
          (
            gradedSubjects.reduce((acc, s) => acc + (s.nilaiAkhir || 0), 0) /
            gradedSubjects.length
          ).toFixed(1)
        )
      : null;
  const jumlahTuntasKkm = gradedSubjects.filter(
    (d) => d.statusKkm === "Tuntas"
  ).length;
  const jumlahPerluPendampingan = gradedSubjects.filter(
    (d) => d.statusKkm === "Perlu Pendampingan"
  ).length;

  const reportNote = reportNoteRows[0] || null;
  const isPublishedReport = reportNote?.statusRapor === "Diterbitkan";

  // 4. Kedisiplinan & Konseling Terbuka (Defense-in-Depth Privasi!)
  const publicSessions = filterPublicCounselingForParents(
    counselingProfile?.sessions || []
  ).map((s) => ({
    id: s.id,
    tanggal: s.tanggal,
    kategori: s.kategori,
    jenisLayanan: s.jenisLayanan,
    statusKasus: s.statusKasus,
    tindakLanjut: s.tindakLanjut || null,
  }));

  const logPengamatanTerbuka = (counselingProfile?.logs || []).map((l) => ({
    id: l.id,
    tanggal: l.tanggal,
    aspekPengamatan: l.aspekPengamatan,
    catatanPerkembangan: l.catatanPerkembangan,
    rekomendasi: l.rekomendasi || null,
    dicatatOlehNama: l.recorderName || "Guru Pembina",
  }));

  const pelanggaran = (disciplineProfile?.violations || []).map((v) => ({
    id: v.id,
    tanggal: v.tanggal,
    kodePelanggaran: v.kodePelanggaran || null,
    namaPelanggaran: v.namaPelanggaran || null,
    kategori: v.kategori || null,
    poin: v.poin,
    status: v.status,
    keterangan: v.keterangan || null,
    tindakLanjut: v.tindakLanjut || null,
  }));

  const suratPeringatan = (disciplineProfile?.warningLetters || []).map((l) => ({
    id: l.id,
    nomorSurat: l.nomorSurat,
    tingkatSp: l.tingkatSp,
    tanggalTerbit: l.tanggalTerbit,
    poinSaatTerbit: l.totalPoinSaatSp,
    statusPanggilan: l.statusPanggilan,
    alasan: l.catatanMediasi || null,
  }));

  const totalPoinAktif = disciplineProfile?.totalPoints ?? 0;
  const statusSanksi = disciplineProfile?.tier?.status || "Kondusif";
  const levelSanksi = disciplineProfile?.tier?.level || "AMAN";

  const jumlahSpAktif = suratPeringatan.filter(
    (sp) => sp.statusPanggilan !== "Hadir"
  ).length;

  const peringatanCepat = buildParentAlerts({
    statusHariIni,
    totalAlfa,
    jumlahPerluPendampingan,
    totalPoinAktif,
    jumlahSpAktif,
    hasParentWhatsapp: Boolean(normalizeIndonesiaPhone(student.noWaOrtu)),
  });

  return {
    periode: periodeDisplay,
    periodeKey,
    tanggalHariIni,
    student: {
      id: student.id,
      nis: student.nis,
      namaLengkap: student.namaLengkap,
      kelas: student.kelas,
      angkatan: student.angkatan,
      jenisKelamin: student.jenisKelamin as "L" | "P",
      status: student.status,
      foto: student.foto || null,
      namaOrtu: student.namaOrtu || null,
      noWaOrtu: student.noWaOrtu || null,
      waOptIn: Boolean(student.waOptIn),
    },
    waliKelas: {
      nama: waliNama,
      nip: matchedWali?.nip || null,
      tingkat: tingkatKelas,
    },
    kehadiran: {
      statusHariIni,
      sesiHariIni,
      totalHadir,
      totalIzin,
      totalSakit,
      totalAlfa,
      totalSesi,
      persentaseSemester,
      trenHarian,
      perMapel,
      riwayat: riwayatKehadiran,
    },
    akademik: {
      rataRataNilai,
      jumlahMapelDinilai: gradedSubjects.length,
      jumlahTuntasKkm,
      jumlahPerluPendampingan,
      kkmDefault,
      daftarNilai,
      catatanWaliKelas: isPublishedReport
        ? reportNote?.catatanWaliKelas || null
        : null,
      statusRapor: reportNote?.statusRapor || "Draf",
      reportNoteId: isPublishedReport ? reportNote?.id || null : null,
    },
    kedisiplinan: {
      totalPoinAktif,
      statusSanksi,
      levelSanksi,
      pelanggaran,
      suratPeringatan,
      logPengamatanTerbuka,
      konselingUmum: publicSessions,
    },
    ekstrakurikuler: ekskulRows.map((e) => ({
      id: e.id,
      nama: e.nama,
      kategori: e.kategori,
      jadwal: e.jadwal || null,
      pembinaNama: e.pembinaNama || null,
      nilaiPredikat: e.nilaiPredikat || null,
      keterangan: e.keterangan || null,
    })),
    riwayatWhatsapp: waLogRows.map((w) => ({
      id: w.id,
      recipientName: w.recipientName,
      recipientPhone: w.recipientPhone,
      kategori: w.kategori,
      pesan: w.pesan,
      status: w.status,
      createdAt: w.createdAt,
      sentAt: w.sentAt || null,
    })),
    konfirmasiOrangTua: ackRows.map((a) => ({
      id: a.id,
      referenceType: a.referenceType as ParentAckReferenceType,
      referenceId: a.referenceId,
      acknowledgedByName: a.acknowledgedByName,
      catatanOrangTua: a.catatanOrangTua || null,
      acknowledgedAt: a.acknowledgedAt,
    })),
    peringatanCepat,
  };
}
