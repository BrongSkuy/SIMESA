import { db } from "@/db";
import {
  academicYears,
  classes,
  lmsAssignments,
  lmsMaterials,
  lmsSubmissions,
  students,
  subjects,
  teachers,
} from "@/db/schema";
import { and, eq, inArray, or, sql } from "drizzle-orm";
import { DEFAULT_PERIODE } from "@/lib/utils";
import type { RequestAuthContext } from "@/lib/rbac-server";
import { verifyTeacherSubjectAccess } from "@/lib/teacher-auth";
import {
  assertSafeRelativePathname,
  removePrivateFileIfExists,
} from "@/lib/file-storage";
import {
  sanitizeUserStorageSegment,
  type LmsKpiStats,
  type LmsStorageProvider,
  type LmsTeachingScopeItem,
} from "@/lib/lms";

export const LMS_FILES_API_PREFIX = "/api/lms/files/";

/**
 * Menentukan storageProvider secara otoritatif di sisi server untuk berkas privat
 * (`/api/lms/files/lms/...`) agar klien tidak dapat memalsukan `"EXTERNAL"` yang
 * mencegah pembersihan berkas yatim.
 */
export function resolvePrivateStorageProviderServer(
  existingProvider?: LmsStorageProvider | null
): "BLOB_PRIVATE" | "LOCAL" {
  if (existingProvider === "BLOB_PRIVATE" || existingProvider === "LOCAL") {
    return existingProvider;
  }
  const hasBlobToken = Boolean(
    process.env.BLOB_READ_WRITE_TOKEN &&
      process.env.BLOB_READ_WRITE_TOKEN.trim() !== ""
  );
  return hasBlobToken ? "BLOB_PRIVATE" : "LOCAL";
}

/**
 * Menormalkan periode input agar nilai filter UI seperti `"all"` tidak pernah
 * tersimpan ke database sebagai periode akademik.
 */
export function resolveValidLmsPeriode(
  requestedPeriode: string | null | undefined,
  fallbackActivePeriode: string
): string {
  const cleaned = String(requestedPeriode || "").trim();
  if (!cleaned || cleaned.toLowerCase() === "all") {
    return fallbackActivePeriode;
  }
  return cleaned;
}

/**
 * Mengambil periode akademik aktif saat ini dengan fallback DEFAULT_PERIODE.
 */
export async function getActivePeriodeServer(): Promise<{
  activePeriode: string;
  availablePeriodes: string[];
}> {
  const rows = await db.select().from(academicYears).all();
  const sorted = [...rows].sort((a, b) => {
    if (a.tahunAjaran !== b.tahunAjaran) {
      return b.tahunAjaran.localeCompare(a.tahunAjaran);
    }
    return b.semester.localeCompare(a.semester);
  });

  const formatted = sorted.map((r) => `${r.tahunAjaran}-${r.semester}`);
  const active = sorted.find((r) => r.isActive);
  const activePeriode = active
    ? `${active.tahunAjaran}-${active.semester}`
    : formatted[0] || DEFAULT_PERIODE;

  const availablePeriodes = Array.from(
    new Set([activePeriode, ...formatted])
  );

  return { activePeriode, availablePeriodes };
}

function parseKelasDiampuList(raw?: string | null): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((k) => k.trim())
    .filter(Boolean);
}

/**
 * Mengambil seluruh pasangan (kelas, mapel) yang sah untuk pengguna:
 * - Admin & Kepala Sekolah: seluruh kombinasi dari tabel subjects (dan daftar kelas master)
 * - Guru: khusus mapel kurikulum yang benar-benar diampunya pada tabel subjects
 */
export async function getTeacherLmsScope(userId: string): Promise<{
  teacher: typeof teachers.$inferSelect | null;
  scope: LmsTeachingScopeItem[];
}> {
  const [teacher] = await db
    .select()
    .from(teachers)
    .where(eq(teachers.userId, userId))
    .limit(1);

  if (!teacher) {
    return { teacher: null, scope: [] };
  }

  const subjectRows = await db
    .select()
    .from(subjects)
    .where(eq(subjects.teacherId, teacher.id))
    .all();

  const scope: LmsTeachingScopeItem[] = [];
  const seen = new Set<string>();

  for (const subj of subjectRows) {
    const mapel = subj.namaMapel.trim();
    if (!mapel || mapel === "Umum") continue;
    for (const kelas of parseKelasDiampuList(subj.kelasDiampu)) {
      const key = `${kelas}::${mapel}`;
      if (seen.has(key)) continue;
      seen.add(key);
      scope.push({
        kelas,
        mapel,
        teacherId: teacher.id,
        teacherName: teacher.namaLengkap,
      });
    }
  }

  scope.sort(
    (a, b) =>
      a.kelas.localeCompare(b.kelas, "id", { numeric: true }) ||
      a.mapel.localeCompare(b.mapel, "id")
  );

  return { teacher, scope };
}

/**
 * Mengambil seluruh cakupan (kelas, mapel) sekolah untuk supervisi Admin / Kepala Sekolah.
 */
export async function getAllSchoolLmsScope(): Promise<{
  scope: LmsTeachingScopeItem[];
  allClasses: string[];
  allSubjects: string[];
}> {
  const [classRows, subjectRows, teacherRows] = await Promise.all([
    db.select().from(classes).all(),
    db.select().from(subjects).all(),
    db.select().from(teachers).all(),
  ]);

  const teacherMap = new Map(teacherRows.map((t) => [t.id, t]));
  const allClasses = classRows
    .map((c) => c.namaKelas.trim())
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b, "id", { numeric: true }));

  const allSubjects = Array.from(
    new Set(
      subjectRows
        .map((s) => s.namaMapel.trim())
        .filter((m) => Boolean(m) && m !== "Umum")
    )
  ).sort((a, b) => a.localeCompare(b, "id"));

  const scope: LmsTeachingScopeItem[] = [];
  const seen = new Set<string>();

  for (const subj of subjectRows) {
    const mapel = subj.namaMapel.trim();
    if (!mapel || mapel === "Umum") continue;
    const t = subj.teacherId ? teacherMap.get(subj.teacherId) : null;
    const assignedClasses = parseKelasDiampuList(subj.kelasDiampu);
    const targetClasses = assignedClasses.length > 0 ? assignedClasses : allClasses;
    for (const kelas of targetClasses) {
      const key = `${kelas}::${mapel}`;
      if (seen.has(key)) continue;
      seen.add(key);
      scope.push({
        kelas,
        mapel,
        teacherId: t?.id ?? null,
        teacherName: t?.namaLengkap ?? null,
      });
    }
  }

  scope.sort(
    (a, b) =>
      a.kelas.localeCompare(b.kelas, "id", { numeric: true }) ||
      a.mapel.localeCompare(b.mapel, "id")
  );

  return { scope, allClasses, allSubjects };
}

/**
 * Mengambil daftar mata pelajaran yang berlaku pada kelas siswa beserta nama guru pengampu.
 */
export async function getStudentClassSubjectsWithTeachers(kelas: string): Promise<{
  subjects: string[];
  subjectTeachers: Record<string, string>;
}> {
  const trimmedKelas = kelas.trim();
  if (!trimmedKelas) return { subjects: [], subjectTeachers: {} };

  const [subjectRows, teacherRows] = await Promise.all([
    db.select().from(subjects).all(),
    db.select().from(teachers).all(),
  ]);
  const teacherById = new Map(teacherRows.map((t) => [t.id, t.namaLengkap]));

  const list = new Set<string>();
  const subjectTeachers: Record<string, string> = {};

  for (const subj of subjectRows) {
    const mapel = subj.namaMapel.trim();
    if (!mapel || mapel === "Umum") continue;
    const classesList = parseKelasDiampuList(subj.kelasDiampu);
    if (classesList.length === 0 || classesList.includes(trimmedKelas)) {
      list.add(mapel);
      const teacherName = subj.teacherId
        ? teacherById.get(subj.teacherId)
        : undefined;
      if (teacherName && (!subjectTeachers[mapel] || classesList.includes(trimmedKelas))) {
        subjectTeachers[mapel] = teacherName;
      }
    }
  }

  return {
    subjects: Array.from(list).sort((a, b) => a.localeCompare(b, "id")),
    subjectTeachers,
  };
}

/**
 * Mengambil daftar mata pelajaran yang berlaku pada kelas siswa.
 */
export async function getStudentClassSubjects(kelas: string): Promise<string[]> {
  const { subjects: list } = await getStudentClassSubjectsWithTeachers(kelas);
  return list;
}

/**
 * Resolusi otomatis pengampu mapel saat Admin membuat materi atau tugas LMS.
 */
export async function resolveSubjectTeacher(
  kelas: string,
  mapel: string,
  fallbackName: string
): Promise<{ teacherId: string | null; teacherName: string }> {
  const trimmedKelas = kelas.trim();
  const trimmedMapel = mapel.trim();

  const subjectRows = await db
    .select()
    .from(subjects)
    .where(eq(subjects.namaMapel, trimmedMapel))
    .all();

  const matched =
    subjectRows.find((s) =>
      parseKelasDiampuList(s.kelasDiampu).includes(trimmedKelas)
    ) || subjectRows.find((s) => s.teacherId);

  if (matched?.teacherId) {
    const [teacher] = await db
      .select()
      .from(teachers)
      .where(eq(teachers.id, matched.teacherId))
      .limit(1);
    if (teacher) {
      return { teacherId: teacher.id, teacherName: teacher.namaLengkap };
    }
  }

  return { teacherId: null, teacherName: fallbackName || "Administrator" };
}

export type LmsScopeAuthResult =
  | {
      ok: true;
      teacherId: string | null;
      teacherName: string;
    }
  | {
      ok: false;
      status: number;
      error: string;
    };

/**
 * Verifikasi otorisasi pengelolaan/baca materi & tugas LMS untuk pasangan (kelas, mapel).
 * - SUPERADMIN / ADMIN: akses penuh (read & write)
 * - KEPALA_SEKOLAH: read-only
 * - Seluruh peran kategori guru: wajib lolos verifyTeacherSubjectAccess(userId, kelas, mapel)
 */
export async function authorizeLmsSubjectScope(
  authCtx: RequestAuthContext,
  kelas: string,
  mapel: string,
  mode: "read" | "write"
): Promise<LmsScopeAuthResult> {
  const trimmedKelas = kelas.trim();
  const trimmedMapel = mapel.trim();

  if (!trimmedKelas || !trimmedMapel) {
    return {
      ok: false,
      status: 400,
      error: "Kelas dan mata pelajaran wajib diisi.",
    };
  }

  if (authCtx.access.isAdmin) {
    if (mode === "write") {
      if (trimmedMapel === "Umum") {
        return {
          ok: false,
          status: 400,
          error:
            "Kategori Umum tidak berlaku untuk LMS. Pilih mata pelajaran kurikulum yang terdaftar.",
        };
      }
      const [[matchedClass], [matchedSubject]] = await Promise.all([
        db
          .select({ id: classes.id })
          .from(classes)
          .where(eq(classes.namaKelas, trimmedKelas))
          .limit(1),
        db
          .select({ id: subjects.id })
          .from(subjects)
          .where(eq(subjects.namaMapel, trimmedMapel))
          .limit(1),
      ]);
      if (!matchedClass) {
        return {
          ok: false,
          status: 400,
          error: `Kelas "${trimmedKelas}" tidak ditemukan di Data Kelas.`,
        };
      }
      if (!matchedSubject) {
        return {
          ok: false,
          status: 400,
          error: `Mata pelajaran "${trimmedMapel}" tidak ditemukan di Data Mata Pelajaran.`,
        };
      }
    }

    const resolved = await resolveSubjectTeacher(
      trimmedKelas,
      trimmedMapel,
      authCtx.session.user.name || "Administrator"
    );
    return {
      ok: true,
      teacherId: resolved.teacherId,
      teacherName: resolved.teacherName,
    };
  }

  if (mode === "read" && authCtx.access.isExecutiveReadOnly) {
    return {
      ok: true,
      teacherId: null,
      teacherName: authCtx.session.user.name || "Kepala Sekolah",
    };
  }

  if (!authCtx.access.canManageLms) {
    return {
      ok: false,
      status: 403,
      error: "Akses ditolak. Anda tidak memiliki kewenangan mengelola LMS.",
    };
  }

  const check = await verifyTeacherSubjectAccess(
    authCtx.userId,
    trimmedKelas,
    trimmedMapel
  );
  if (!check.ok) {
    return { ok: false, status: check.status, error: check.error };
  }

  return {
    ok: true,
    teacherId: check.teacher.id,
    teacherName: check.teacher.namaLengkap,
  };
}

/**
 * Mengambil profil siswa untuk pengguna login (menolak siswa nonaktif untuk aksi tulis/unggah).
 */
export async function getStudentProfileForLms(
  userId: string,
  requireActive = false
): Promise<
  | { ok: true; student: typeof students.$inferSelect }
  | { ok: false; status: number; error: string }
> {
  const [student] = await db
    .select()
    .from(students)
    .where(eq(students.userId, userId))
    .limit(1);

  if (!student) {
    return {
      ok: false,
      status: 404,
      error: "Profil siswa tidak ditemukan untuk akun ini.",
    };
  }

  if (requireActive && student.status !== "aktif") {
    return {
      ok: false,
      status: 403,
      error:
        "Akun siswa berstatus nonaktif sehingga tidak dapat mengunggah atau mengumpulkan tugas.",
    };
  }

  return { ok: true, student };
}

/**
 * Mencegah serangan File Reference Hijacking (IDOR):
 * Memastikan setiap URL berkas privat (/api/lms/files/lms/...) yang diikat baru
 * benar-benar diunggah oleh caller (prefix lms/<safeUserId>/), kecuali sama persis
 * dengan URL yang sudah melekat pada record sebelumnya.
 */
export function assertLmsFileOwnership(params: {
  userId: string;
  fileUrl?: string | null;
  existingAllowedUrl?: string | null;
  isAdmin?: boolean;
}): { ok: true; pathname: string | null } | { ok: false; error: string } {
  const raw = (params.fileUrl || "").trim();
  if (!raw) return { ok: true, pathname: null };

  // Jika tidak berubah dari URL yang sudah sah tersimpan pada record ini
  if (params.existingAllowedUrl && raw === params.existingAllowedUrl) {
    if (raw.startsWith(LMS_FILES_API_PREFIX)) {
      try {
        const safe = assertSafeRelativePathname(
          raw.slice(LMS_FILES_API_PREFIX.length)
        );
        return { ok: true, pathname: safe };
      } catch {
        return { ok: false, error: "Jalur berkas lampiran tidak valid." };
      }
    }
    return { ok: true, pathname: null };
  }

  // Tolak seluruh jalur internal /api/* yang bukan /api/lms/files/lms/...
  if (raw.startsWith("/") && !raw.startsWith(LMS_FILES_API_PREFIX)) {
    return {
      ok: false,
      error: "Jalur berkas internal tidak diizinkan untuk lampiran LMS.",
    };
  }

  if (raw.startsWith(LMS_FILES_API_PREFIX)) {
    let safePathname: string;
    try {
      safePathname = assertSafeRelativePathname(
        raw.slice(LMS_FILES_API_PREFIX.length)
      );
    } catch {
      return { ok: false, error: "Jalur berkas lampiran LMS tidak valid." };
    }

    if (!safePathname.startsWith("lms/")) {
      return { ok: false, error: "Jalur berkas harus berasal dari modul LMS." };
    }

    const expectedPrefix = `lms/${sanitizeUserStorageSegment(params.userId)}/`;
    if (!params.isAdmin && !safePathname.startsWith(expectedPrefix)) {
      return {
        ok: false,
        error:
          "Akses ditolak: Berkas lampiran yang dipilih bukan milik akun Anda.",
      };
    }

    return { ok: true, pathname: safePathname };
  }

  return { ok: true, pathname: null };
}

/**
 * Verifikasi ketat izin unduh berkas privat LMS pada `GET /api/lms/files/[...pathname]`.
 * - Admin / Kepala Sekolah: boleh mengunduh seluruh berkas LMS.
 * - Pemilik unggahan (prefix path `lms/<safeUserId>/...`): boleh mengunduh berkas miliknya sendiri.
 * - Siswa: hanya materi terpublikasi kelasnya, lampiran tugas non-draf kelasnya, dan submission miliknya sendiri.
 * - Guru: hanya materi/tugas/submission pada mapel & kelas yang diampunya.
 */
export async function authorizeLmsPrivateFileAccess(
  authCtx: RequestAuthContext,
  safePathname: string
): Promise<{ allowed: boolean; error?: string }> {
  if (!safePathname.startsWith("lms/")) {
    return { allowed: false, error: "Berkas tidak ditemukan" };
  }

  if (!authCtx.access.canViewLms) {
    return {
      allowed: false,
      error: "Akses ditolak. Peran Anda tidak memiliki akses ke modul LMS.",
    };
  }

  if (authCtx.access.isAdmin || authCtx.access.isExecutiveReadOnly) {
    return { allowed: true };
  }

  // Pemilik unggahan sendiri (berguna saat pratinjau segera setelah upload sebelum simpan form)
  const ownerPrefix = `lms/${sanitizeUserStorageSegment(authCtx.userId)}/`;
  if (safePathname.startsWith(ownerPrefix)) {
    if (authCtx.access.canSubmitLms) {
      const stu = await getStudentProfileForLms(authCtx.userId, true);
      if (!stu.ok) {
        return { allowed: false, error: stu.error };
      }
    }
    return { allowed: true };
  }

  const targetUrl = `${LMS_FILES_API_PREFIX}${safePathname}`;

  const [matchingMaterials, matchingAssignments, matchingSubmissions] =
    await Promise.all([
      db
        .select()
        .from(lmsMaterials)
        .where(eq(lmsMaterials.fileUrl, targetUrl))
        .all(),
      db
        .select()
        .from(lmsAssignments)
        .where(eq(lmsAssignments.lampiranUrl, targetUrl))
        .all(),
      db
        .select()
        .from(lmsSubmissions)
        .where(eq(lmsSubmissions.fileUrl, targetUrl))
        .all(),
    ]);

  let sawAnyRecord = false;
  let lastDeniedError: string | undefined;

  // 1. Cek seluruh baris yang cocok di lmsMaterials
  if (matchingMaterials.length > 0) {
    sawAnyRecord = true;
    if (authCtx.access.canSubmitLms) {
      const stu = await getStudentProfileForLms(authCtx.userId, false);
      if (
        stu.ok &&
        matchingMaterials.some((m) => stu.student.kelas === m.kelas)
      ) {
        return { allowed: true };
      }
      lastDeniedError = "Anda tidak memiliki izin mengakses berkas materi ini.";
    } else {
      for (const material of matchingMaterials) {
        const teacherAuth = await authorizeLmsSubjectScope(
          authCtx,
          material.kelas,
          material.mapel,
          "read"
        );
        if (teacherAuth.ok) {
          return { allowed: true };
        }
        lastDeniedError = teacherAuth.error;
      }
    }
  }

  // 2. Cek seluruh baris yang cocok di lmsAssignments
  if (matchingAssignments.length > 0) {
    sawAnyRecord = true;
    if (authCtx.access.canSubmitLms) {
      const stu = await getStudentProfileForLms(authCtx.userId, false);
      if (stu.ok) {
        const nonDraft = matchingAssignments.filter((a) => a.status !== "Draf");
        if (nonDraft.some((a) => stu.student.kelas === a.kelas)) {
          return { allowed: true };
        }
        // Izinkan siswa yang sudah pernah mengumpulkan tugas kelas lama tetap mengunduh soalnya
        const nonDraftIds = nonDraft.map((a) => a.id);
        if (nonDraftIds.length > 0) {
          const [pastSub] = await db
            .select({ id: lmsSubmissions.id })
            .from(lmsSubmissions)
            .where(
              and(
                inArray(lmsSubmissions.assignmentId, nonDraftIds),
                eq(lmsSubmissions.studentId, stu.student.id)
              )
            )
            .limit(1);
          if (pastSub) {
            return { allowed: true };
          }
        }
      }
      lastDeniedError =
        "Anda tidak memiliki izin mengakses berkas lampiran tugas ini.";
    } else {
      for (const assignment of matchingAssignments) {
        const teacherAuth = await authorizeLmsSubjectScope(
          authCtx,
          assignment.kelas,
          assignment.mapel,
          "read"
        );
        if (teacherAuth.ok) {
          return { allowed: true };
        }
        lastDeniedError = teacherAuth.error;
      }
    }
  }

  // 3. Cek seluruh baris yang cocok di lmsSubmissions (anti-IDOR: siswa lain DILARANG mengunduh)
  if (matchingSubmissions.length > 0) {
    sawAnyRecord = true;
    if (authCtx.access.canSubmitLms) {
      const stu = await getStudentProfileForLms(authCtx.userId, false);
      if (
        stu.ok &&
        matchingSubmissions.some((s) => stu.student.id === s.studentId)
      ) {
        return { allowed: true };
      }
      lastDeniedError =
        "Akses ditolak: Anda hanya diperbolehkan mengunduh berkas jawaban milik Anda sendiri.";
    } else {
      const parentAsgIds = Array.from(
        new Set(matchingSubmissions.map((s) => s.assignmentId))
      );
      const parentAssignments =
        parentAsgIds.length > 0
          ? await db
              .select()
              .from(lmsAssignments)
              .where(inArray(lmsAssignments.id, parentAsgIds))
              .all()
          : [];
      for (const parentAssignment of parentAssignments) {
        const teacherAuth = await authorizeLmsSubjectScope(
          authCtx,
          parentAssignment.kelas,
          parentAssignment.mapel,
          "read"
        );
        if (teacherAuth.ok) {
          return { allowed: true };
        }
        lastDeniedError = teacherAuth.error;
      }
      if (parentAssignments.length === 0) {
        lastDeniedError = "Tugas terkait tidak ditemukan.";
      }
    }
  }

  if (sawAnyRecord) {
    return {
      allowed: false,
      error: lastDeniedError || "Anda tidak memiliki izin mengakses berkas ini.",
    };
  }

  return {
    allowed: false,
    error: "Berkas tidak ditemukan atau Anda tidak memiliki izin akses.",
  };
}

/**
 * Menghapus berkas privat LMS secara aman hanya apabila tidak ada lagi baris
 * di lmsMaterials, lmsAssignments, maupun lmsSubmissions yang masih mereferensikannya.
 */
export async function cleanupLmsFileIfUnreferenced(
  fileUrl?: string | null,
  storageProvider?: LmsStorageProvider | null
): Promise<void> {
  if (!fileUrl || storageProvider === "EXTERNAL") return;
  if (!fileUrl.startsWith(LMS_FILES_API_PREFIX)) return;
  // Jangan pernah hapus berkas sampel bawaan read-only
  if (fileUrl.startsWith(`${LMS_FILES_API_PREFIX}lms/samples/`)) return;

  const [[matRef], [asgRef], [subRef]] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)` })
      .from(lmsMaterials)
      .where(eq(lmsMaterials.fileUrl, fileUrl)),
    db
      .select({ count: sql<number>`count(*)` })
      .from(lmsAssignments)
      .where(eq(lmsAssignments.lampiranUrl, fileUrl)),
    db
      .select({ count: sql<number>`count(*)` })
      .from(lmsSubmissions)
      .where(eq(lmsSubmissions.fileUrl, fileUrl)),
  ]);

  const totalRefs =
    Number(matRef?.count || 0) +
    Number(asgRef?.count || 0) +
    Number(subRef?.count || 0);

  if (totalRefs === 0) {
    await removePrivateFileIfExists(fileUrl, storageProvider);
  }
}

/**
 * Menghitung KPI ringkas LMS berdasarkan cakupan akses pengguna dan periode.
 */
export async function computeLmsKpiStats(params: {
  roleMode: "admin" | "executive" | "guru" | "siswa";
  periode?: string;
  teachingScope?: LmsTeachingScopeItem[];
  student?: typeof students.$inferSelect | null;
}): Promise<LmsKpiStats> {
  const { roleMode, periode, teachingScope = [], student } = params;

  const materialConds = periode ? [eq(lmsMaterials.periode, periode)] : [];
  const assignmentConds = periode ? [eq(lmsAssignments.periode, periode)] : [];

  if (roleMode === "siswa") {
    if (!student) {
      return {
        totalMateri: 0,
        materiTerpublikasi: 0,
        totalTugas: 0,
        tugasAktif: 0,
        menungguDinilai: 0,
        totalPengumpulan: 0,
        tingkatPengumpulanPersen: 0,
        tugasBelumDikumpulkan: 0,
        rataRataNilai: null,
      };
    }

    const [mats, classAsgs, subs] = await Promise.all([
      db
        .select()
        .from(lmsMaterials)
        .where(
          and(
            eq(lmsMaterials.kelas, student.kelas),
            ...materialConds
          )
        )
        .all(),
      db
        .select()
        .from(lmsAssignments)
        .where(
          and(
            eq(lmsAssignments.kelas, student.kelas),
            inArray(lmsAssignments.status, ["Aktif", "Ditutup"]),
            ...assignmentConds
          )
        )
        .all(),
      db
        .select()
        .from(lmsSubmissions)
        .where(eq(lmsSubmissions.studentId, student.id))
        .all(),
    ]);

    // Sertakan juga tugas dari kelas lama yang sudah memiliki riwayat pengumpulan siswa ini
    const classAsgIdSet = new Set(classAsgs.map((a) => a.id));
    const extraSubAsgIds = subs
      .map((s) => s.assignmentId)
      .filter((aid) => !classAsgIdSet.has(aid));
    const extraAsgs =
      extraSubAsgIds.length > 0
        ? await db
            .select()
            .from(lmsAssignments)
            .where(
              and(
                inArray(lmsAssignments.id, extraSubAsgIds),
                inArray(lmsAssignments.status, ["Aktif", "Ditutup"]),
                ...assignmentConds
              )
            )
            .all()
        : [];
    const asgs = [...classAsgs, ...extraAsgs];

    const asgIdSet = new Set(asgs.map((a) => a.id));
    const relevantSubs = subs.filter((s) => asgIdSet.has(s.assignmentId));
    const subByAsgId = new Map(relevantSubs.map((s) => [s.assignmentId, s]));

    const tugasAktif = classAsgs.filter((a) => a.status === "Aktif").length;
    const tugasBelumDikumpulkan = classAsgs.filter(
      (a) => a.status === "Aktif" && !subByAsgId.has(a.id)
    ).length;
    const gradedScores = relevantSubs
      .map((s) => s.nilai)
      .filter((n): n is number => typeof n === "number" && Number.isFinite(n));
    const rataRataNilai =
      gradedScores.length > 0
        ? Number(
            (
              gradedScores.reduce((acc, cur) => acc + cur, 0) /
              gradedScores.length
            ).toFixed(1)
          )
        : null;

    return {
      totalMateri: mats.length,
      materiTerpublikasi: mats.length,
      totalTugas: asgs.length,
      tugasAktif,
      menungguDinilai: relevantSubs.filter((s) => s.status !== "Dinilai").length,
      totalPengumpulan: relevantSubs.length,
      tingkatPengumpulanPersen:
        asgs.length > 0
          ? Math.round((relevantSubs.length / asgs.length) * 100)
          : 0,
      tugasBelumDikumpulkan,
      rataRataNilai,
    };
  }

  // Admin / Executive / Guru
  let mats: Array<typeof lmsMaterials.$inferSelect> = [];
  let asgs: Array<typeof lmsAssignments.$inferSelect> = [];

  if (roleMode === "guru") {
    if (teachingScope.length === 0) {
      return {
        totalMateri: 0,
        materiTerpublikasi: 0,
        totalTugas: 0,
        tugasAktif: 0,
        menungguDinilai: 0,
        totalPengumpulan: 0,
        tingkatPengumpulanPersen: 0,
      };
    }

    const pairMatConds = teachingScope.map((p) =>
      and(eq(lmsMaterials.kelas, p.kelas), eq(lmsMaterials.mapel, p.mapel))
    );
    const pairAsgConds = teachingScope.map((p) =>
      and(eq(lmsAssignments.kelas, p.kelas), eq(lmsAssignments.mapel, p.mapel))
    );

    [mats, asgs] = await Promise.all([
      db
        .select()
        .from(lmsMaterials)
        .where(and(or(...pairMatConds), ...materialConds))
        .all(),
      db
        .select()
        .from(lmsAssignments)
        .where(and(or(...pairAsgConds), ...assignmentConds))
        .all(),
    ]);
  } else {
    [mats, asgs] = await Promise.all([
      materialConds.length > 0
        ? db
            .select()
            .from(lmsMaterials)
            .where(and(...materialConds))
            .all()
        : db.select().from(lmsMaterials).all(),
      assignmentConds.length > 0
        ? db
            .select()
            .from(lmsAssignments)
            .where(and(...assignmentConds))
            .all()
        : db.select().from(lmsAssignments).all(),
    ]);
  }

  const assignmentIds = asgs.map((a) => a.id);
  const subs =
    assignmentIds.length > 0
      ? await db
          .select()
          .from(lmsSubmissions)
          .where(inArray(lmsSubmissions.assignmentId, assignmentIds))
          .all()
      : [];

  // Hitung estimasi total ekspektasi pengumpulan (siswa aktif di kelas + siswa pindah/nonaktif yang sudah mengumpulkan)
  const nonDraftAsgs = asgs.filter((a) => a.status !== "Draf");
  const distinctClasses = Array.from(new Set(nonDraftAsgs.map((a) => a.kelas)));
  const activeStudentIdsByClass = new Map<string, Set<string>>();

  if (distinctClasses.length > 0) {
    const activeStudents = await db
      .select({ id: students.id, kelas: students.kelas })
      .from(students)
      .where(
        and(
          eq(students.status, "aktif"),
          inArray(students.kelas, distinctClasses)
        )
      )
      .all();
    for (const s of activeStudents) {
      const set = activeStudentIdsByClass.get(s.kelas) ?? new Set<string>();
      set.add(s.id);
      activeStudentIdsByClass.set(s.kelas, set);
    }
  }

  const submittedStudentIdsByAsg = new Map<string, Set<string>>();
  for (const sub of subs) {
    const set = submittedStudentIdsByAsg.get(sub.assignmentId) ?? new Set<string>();
    set.add(sub.studentId);
    submittedStudentIdsByAsg.set(sub.assignmentId, set);
  }

  const expectedSubmissions = nonDraftAsgs.reduce((acc, a) => {
    const activeIds = activeStudentIdsByClass.get(a.kelas) ?? new Set<string>();
    const submittedIds = submittedStudentIdsByAsg.get(a.id) ?? new Set<string>();
    let extraCount = 0;
    for (const sid of submittedIds) {
      if (!activeIds.has(sid)) extraCount += 1;
    }
    return acc + activeIds.size + extraCount;
  }, 0);

  const nonDraftIds = new Set(nonDraftAsgs.map((a) => a.id));
  const nonDraftSubsCount = subs.filter((s) =>
    nonDraftIds.has(s.assignmentId)
  ).length;

  const tingkatPengumpulanPersen =
    expectedSubmissions > 0
      ? Math.min(100, Math.round((nonDraftSubsCount / expectedSubmissions) * 100))
      : 0;

  return {
    totalMateri: mats.length,
    materiTerpublikasi: mats.length,
    totalTugas: asgs.length,
    tugasAktif: asgs.filter((a) => a.status === "Aktif").length,
    menungguDinilai: subs.filter((s) => s.status !== "Dinilai").length,
    totalPengumpulan: subs.length,
    tingkatPengumpulanPersen,
  };
}
