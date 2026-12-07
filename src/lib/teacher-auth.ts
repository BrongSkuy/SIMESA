import { db } from "@/db";
import { classes, subjects, teachers, type Teacher } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import {
  getHomeroomClassesForUser,
  type RequestAuthContext,
} from "@/lib/rbac-server";
import {
  canUseHomeroomAttendance,
  HOMEROOM_ATTENDANCE_MAPEL,
} from "@/lib/attendance-access";

export type TeacherSubjectAuthResult =
  | { ok: true; teacher: Teacher }
  | { ok: false; status: number; error: string };

export type TeacherClassAuthResult =
  | {
      ok: true;
      teacher: Teacher;
      isWaliKelas: boolean;
      taughtMapelsInClass: string[];
    }
  | { ok: false; status: number; error: string };

function parseAssignedClasses(kelasDiampu: string | null): string[] {
  if (!kelasDiampu) return [];
  return kelasDiampu
    .split(",")
    .map((k) => k.trim())
    .filter(Boolean);
}

/**
 * Verifikasi bahwa akun Guru benar-benar ditugaskan mengajar mata pelajaran
 * kurikulum (`mapel`) tertentu di `kelas` tersebut. Menolak `"Umum"` dan mapel kosong.
 */
export async function verifyTeacherSubjectAccess(
  userId: string,
  kelas: string,
  mapel: string
): Promise<TeacherSubjectAuthResult> {
  const trimmedKelas = kelas.trim();
  const trimmedMapel = mapel.trim();

  if (!trimmedKelas || !trimmedMapel) {
    return {
      ok: false,
      status: 400,
      error: "Parameter kelas dan mata pelajaran wajib diisi.",
    };
  }

  if (trimmedMapel === "Umum") {
    return {
      ok: false,
      status: 403,
      error:
        "Akses Ditolak: Kategori Umum / Non-Mapel tidak berlaku untuk akun Guru. Pilih mata pelajaran kurikulum yang Anda ampu.",
    };
  }

  const [teacher] = await db
    .select()
    .from(teachers)
    .where(eq(teachers.userId, userId));

  if (!teacher) {
    return {
      ok: false,
      status: 404,
      error: "Data guru tidak ditemukan.",
    };
  }

  const subjectRows = await db
    .select()
    .from(subjects)
    .where(
      and(
        eq(subjects.teacherId, teacher.id),
        eq(subjects.namaMapel, trimmedMapel)
      )
    )
    .all();

  if (subjectRows.length === 0) {
    return {
      ok: false,
      status: 403,
      error: "Akses Ditolak: Anda tidak ditugaskan untuk mata pelajaran ini.",
    };
  }

  const teachesInClass = subjectRows.some((row) =>
    parseAssignedClasses(row.kelasDiampu).includes(trimmedKelas)
  );

  if (!teachesInClass) {
    return {
      ok: false,
      status: 403,
      error:
        "Akses Ditolak: Anda tidak ditugaskan untuk mengajar mata pelajaran ini di kelas tersebut.",
    };
  }

  return { ok: true, teacher };
}

/**
 * Verifikasi bahwa akun Guru memiliki akses ke `kelas` (mengajar minimal
 * satu mata pelajaran di kelas tersebut atau ditunjuk sebagai Wali Kelas).
 */
export async function verifyTeacherClassAccess(
  userId: string,
  kelas: string
): Promise<TeacherClassAuthResult> {
  const trimmedKelas = kelas.trim();

  if (!trimmedKelas) {
    return {
      ok: false,
      status: 400,
      error: "Parameter kelas wajib diisi.",
    };
  }

  const [teacher] = await db
    .select()
    .from(teachers)
    .where(eq(teachers.userId, userId));

  if (!teacher) {
    return {
      ok: false,
      status: 404,
      error: "Data guru tidak ditemukan.",
    };
  }

  const [kelasRecord] = await db
    .select()
    .from(classes)
    .where(eq(classes.namaKelas, trimmedKelas));

  const homerooms = await getHomeroomClassesForUser(userId);
  const isWaliKelas =
    kelasRecord?.waliKelas?.trim().toLowerCase() ===
      teacher.namaLengkap.trim().toLowerCase() ||
    homerooms.some(
      (k) => k.trim().toLowerCase() === trimmedKelas.toLowerCase()
    );

  const mySubjects = await db
    .select()
    .from(subjects)
    .where(eq(subjects.teacherId, teacher.id))
    .all();

  const taughtMapelsInClass = Array.from(
    new Set(
      mySubjects
        .filter(
          (s) =>
            s.namaMapel &&
            s.namaMapel !== "Umum" &&
            parseAssignedClasses(s.kelasDiampu).includes(trimmedKelas)
        )
        .map((s) => s.namaMapel)
    )
  );

  if (!isWaliKelas && taughtMapelsInClass.length === 0) {
    return {
      ok: false,
      status: 403,
      error: "Akses Ditolak: Anda tidak memiliki penugasan di kelas ini.",
    };
  }

  return {
    ok: true,
    teacher,
    isWaliKelas,
    taughtMapelsInClass,
  };
}

export type AttendanceAuthResult =
  | { ok: true; mapel: string }
  | { ok: false; status: number; error: string };

/**
 * Verifikasi terpusat untuk akses presensi (GET / POST / DELETE / history):
 * - ADMIN / SUPERADMIN: semua kelas & semua mapel termasuk "Umum"
 * - KEPALA_SEKOLAH (mode === "read"): semua kelas & semua mapel termasuk "Umum"
 * - GURU_PIKET: semua kelas untuk "Umum" ("Absen Pagi (Wali Kelas)")
 * - WALI_KELAS: khusus kelas binaannya sendiri untuk "Umum" ("Absen Pagi (Wali Kelas)")
 * - GURU Mapel: hanya mapel kurikulum yang benar-benar diajar pada kelas tersebut
 */
export async function verifyAttendanceAccess(
  authCtx: RequestAuthContext,
  kelas: string,
  rawMapel: string | null | undefined,
  mode: "read" | "write"
): Promise<AttendanceAuthResult> {
  const trimmedKelas = kelas.trim();
  const trimmedMapel = (rawMapel || "").trim();
  const resolvedMapel = trimmedMapel || HOMEROOM_ATTENDANCE_MAPEL;

  if (!trimmedKelas) {
    return { ok: false, status: 400, error: "Parameter kelas wajib diisi." };
  }

  if (authCtx.access.isAdmin) {
    return { ok: true, mapel: resolvedMapel };
  }

  if (mode === "read" && authCtx.access.isExecutiveReadOnly) {
    return { ok: true, mapel: resolvedMapel };
  }

  const isUmum = !trimmedMapel || trimmedMapel === HOMEROOM_ATTENDANCE_MAPEL;
  if (isUmum) {
    const isGuruPiket = authCtx.allRoles.includes("GURU_PIKET");
    if (isGuruPiket) {
      return { ok: true, mapel: HOMEROOM_ATTENDANCE_MAPEL };
    }

    const waliClasses = await getHomeroomClassesForUser(authCtx.userId);
    if (
      canUseHomeroomAttendance({
        kelas: trimmedKelas,
        waliClasses,
        isGuruPiket: false,
        isAdminOrExecutive: false,
      })
    ) {
      return { ok: true, mapel: HOMEROOM_ATTENDANCE_MAPEL };
    }

    return {
      ok: false,
      status: 403,
      error:
        "Akses Ditolak: Absen Pagi (Wali Kelas) hanya dapat diakses oleh Wali Kelas kelas tersebut, Guru Piket, atau Administrator.",
    };
  }

  const subjectCheck = await verifyTeacherSubjectAccess(
    authCtx.userId,
    trimmedKelas,
    trimmedMapel
  );
  if (!subjectCheck.ok) {
    return {
      ok: false,
      status: subjectCheck.status,
      error: subjectCheck.error,
    };
  }

  return { ok: true, mapel: trimmedMapel };
}

