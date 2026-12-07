import { db } from "@/db";
import { user, userRoles } from "@/db/auth-schema";
import { classes, extracurriculars, teachers } from "@/db/schema";
import { and, eq, inArray, ne } from "drizzle-orm";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import {
  computeModuleAccess,
  isTeacherCategoryRole,
  parseRoleMetadata,
  type AppRole,
  type ModuleAccessFlags,
} from "@/lib/rbac";

export interface AdditionalRoleDetail {
  role: AppRole;
  kelas?: string;
  ekskul?: string;
}

/**
 * Mengambil nama-nama ekstrakurikuler aktif yang menunjuk user ini sebagai `pembinaUserId`.
 * Aman dipanggil bahkan jika tabel belum diinisialisasi.
 */
export async function getAssignedEkskulNamesByPembina(
  userId: string
): Promise<string[]> {
  try {
    const rows = await db
      .select({ nama: extracurriculars.nama })
      .from(extracurriculars)
      .where(
        and(
          eq(extracurriculars.pembinaUserId, userId),
          eq(extracurriculars.isActive, true)
        )
      )
      .all();
    return rows
      .map((r) => r.nama.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

/**
 * Mengambil daftar peran lengkap milik seorang user dari database (Server-only).
 * Otomatis mengenali penugasan `extracurriculars.pembinaUserId` sebagai peran efektif `PEMBINA_EKSKUL`
 * agar guru yang ditunjuk sebagai pembina di `/admin/ekskul` langsung memiliki akses `/guru/ekskul`.
 */
export async function getUserFullRoles(userId: string): Promise<{
  primaryRole: AppRole;
  additionalRoles: AppRole[];
  additionalRoleDetails: AdditionalRoleDetail[];
  allRoles: AppRole[];
}> {
  const [[userRecord], additionalRows] = await Promise.all([
    db
      .select({ appRole: user.appRole })
      .from(user)
      .where(eq(user.id, userId))
      .limit(1),
    db
      .select({ role: userRoles.role, metadata: userRoles.metadata })
      .from(userRoles)
      .where(eq(userRoles.userId, userId)),
  ]);

  const primaryRole = (userRecord?.appRole?.toUpperCase() as AppRole) || "SISWA";

  const additionalRoleDetails: AdditionalRoleDetail[] = additionalRows.map(
    (row) => {
      const meta = parseRoleMetadata(row.metadata);
      return {
        role: row.role.toUpperCase() as AppRole,
        ...(meta.kelas ? { kelas: meta.kelas } : {}),
        ...(meta.ekskul ? { ekskul: meta.ekskul } : {}),
      };
    }
  );

  const additionalRoles = additionalRoleDetails.map((r) => r.role);

  const allRolesSet = new Set<AppRole>([primaryRole, ...additionalRoles]);

  // Sinkronisasi otomatis penugasan pembina ekskul dari tabel extracurriculars (khusus kategori guru)
  if (isTeacherCategoryRole(primaryRole)) {
    const managedEkskuls = await getAssignedEkskulNamesByPembina(userId);
    if (managedEkskuls.length > 0) {
      allRolesSet.add("PEMBINA_EKSKUL");
      const existingPembinaIdx = additionalRoleDetails.findIndex(
        (d) => d.role === "PEMBINA_EKSKUL"
      );
      if (existingPembinaIdx >= 0) {
        const fromMeta = (additionalRoleDetails[existingPembinaIdx].ekskul || "")
          .split(",")
          .map((e) => e.trim())
          .filter(Boolean);
        const merged = Array.from(new Set([...managedEkskuls, ...fromMeta]));
        additionalRoleDetails[existingPembinaIdx] = {
          ...additionalRoleDetails[existingPembinaIdx],
          ekskul: merged.join(", "),
        };
      } else if (primaryRole !== "PEMBINA_EKSKUL") {
        additionalRoles.push("PEMBINA_EKSKUL");
        additionalRoleDetails.push({
          role: "PEMBINA_EKSKUL",
          ekskul: managedEkskuls.join(", "),
        });
      }
    }
  }

  const allRoles = Array.from(allRolesSet);

  return { primaryRole, additionalRoles, additionalRoleDetails, allRoles };
}

export interface RequestAuthContext {
  session: NonNullable<Awaited<ReturnType<typeof auth.api.getSession>>>;
  userId: string;
  primaryRole: AppRole;
  additionalRoles: AppRole[];
  allRoles: AppRole[];
  access: ModuleAccessFlags;
  reqHeaders: Headers;
}

/**
 * Resolusi sesi + peran lengkap (multi-role) + matriks hak akses modul
 * secara seragam untuk seluruh API route. Mengembalikan null jika belum login.
 */
export async function getRequestAuth(): Promise<RequestAuthContext | null> {
  const reqHeaders = await headers();
  const session = await auth.api.getSession({ headers: reqHeaders });
  if (!session) return null;

  const { primaryRole, additionalRoles, allRoles } = await getUserFullRoles(
    session.user.id
  );
  const access = computeModuleAccess(allRoles);

  return {
    session,
    userId: session.user.id,
    primaryRole,
    additionalRoles,
    allRoles,
    access,
    reqHeaders,
  };
}

/**
 * Mengambil daftar nama kelas binaan (homeroom) milik seorang user
 * dari `user_roles.metadata.kelas` maupun `classes.waliKelas` (case-insensitive).
 */
export async function getHomeroomClassesForUser(
  userId: string
): Promise<string[]> {
  const [[userRow], [teacherRow], waliRows, allClasses] = await Promise.all([
    db
      .select({ name: user.name })
      .from(user)
      .where(eq(user.id, userId))
      .limit(1),
    db
      .select({ namaLengkap: teachers.namaLengkap })
      .from(teachers)
      .where(eq(teachers.userId, userId))
      .limit(1),
    db
      .select({ metadata: userRoles.metadata })
      .from(userRoles)
      .where(and(eq(userRoles.userId, userId), eq(userRoles.role, "WALI_KELAS")))
      .all(),
    db
      .select({ namaKelas: classes.namaKelas, waliKelas: classes.waliKelas })
      .from(classes)
      .all(),
  ]);

  const validNames = new Set(allClasses.map((c) => c.namaKelas));
  const result = new Set<string>();

  for (const row of waliRows) {
    const k = parseRoleMetadata(row.metadata).kelas?.trim();
    if (k && validNames.has(k)) result.add(k);
  }

  const candidateNames = new Set(
    [teacherRow?.namaLengkap, userRow?.name]
      .map((n) => n?.trim().toLowerCase())
      .filter((n): n is string => Boolean(n))
  );

  if (candidateNames.size > 0) {
    for (const cls of allClasses) {
      const wali = cls.waliKelas?.trim().toLowerCase();
      if (wali && candidateNames.has(wali)) {
        result.add(cls.namaKelas);
      }
    }
  }

  return Array.from(result);
}

/**
 * Mengecek apakah user berwenang mengelola data kesiswaan (Buku Poin / Surat / Home Visit)
 * untuk siswa pada `targetKelas`.
 * - SUPERADMIN / ADMIN / GURU_BK: seluruh sekolah + boleh terbitkan/hapus sanksi berat (SP 3 / DO)
 * - GURU_PIKET: boleh mencatat/mengelola pelanggaran sekolah (bukan SP 3 / DO, bukan Home Visit BK)
 * - WALI_KELAS: hanya kelas binaannya (bukan SP 3 / DO)
 */
export async function checkKesiswaanScope(
  authCtx: RequestAuthContext,
  targetKelas: string | null | undefined,
  options?: {
    requireHeavySanctionAuthority?: boolean;
    allowGuruPiket?: boolean;
  }
): Promise<{ allowed: boolean; error?: string }> {
  const isFullAuthority =
    authCtx.access.isAdmin || authCtx.allRoles.includes("GURU_BK");

  if (options?.requireHeavySanctionAuthority) {
    if (!isFullAuthority) {
      return {
        allowed: false,
        error:
          "Akses ditolak: Penerbitan atau penghapusan SP 3 / Surat Pernyataan Siap DO hanya berwenang dilakukan oleh Guru BK atau Administrator.",
      };
    }
    return { allowed: true };
  }

  if (isFullAuthority) {
    return { allowed: true };
  }

  const isGuruPiket = authCtx.allRoles.includes("GURU_PIKET");
  if (isGuruPiket && options?.allowGuruPiket !== false) {
    return { allowed: true };
  }

  const homerooms = await getHomeroomClassesForUser(authCtx.userId);
  if (
    targetKelas &&
    homerooms.some(
      (k) => k.trim().toLowerCase() === targetKelas.trim().toLowerCase()
    )
  ) {
    return { allowed: true };
  }

  return {
    allowed: false,
    error:
      "Akses ditolak: Anda hanya berwenang mengelola data kesiswaan untuk siswa pada kelas binaan Anda.",
  };
}

/**
 * Ekstrak alamat IP klien dari header HTTP (Server-only)
 */
export function getRequestIp(reqHeaders: Headers): string {
  return (
    reqHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    reqHeaders.get("x-real-ip") ||
    "127.0.0.1"
  );
}

/**
 * Menyinkronkan nama wali kelas di tabel classes serta mencegah duplikasi
 * wali kelas di user_roles untuk kelas yang sama saat peran WALI_KELAS diubah
 */
export async function syncWaliKelasAssignment(
  executor: Pick<typeof db, "select" | "update" | "delete">,
  params: {
    userId?: string;
    teacherName: string;
    previousNames?: string[];
    oldKelas?: string | null;
    newKelas?: string | null;
  }
): Promise<void> {
  const { userId, teacherName, previousNames = [], oldKelas, newKelas } = params;
  const namesToClear = Array.from(
    new Set([teacherName, ...previousNames].filter(Boolean))
  );

  if (oldKelas && oldKelas !== newKelas && namesToClear.length > 0) {
    await executor
      .update(classes)
      .set({ waliKelas: null })
      .where(
        and(
          eq(classes.namaKelas, oldKelas),
          inArray(classes.waliKelas, namesToClear)
        )
      )
      .run();
  }

  if (newKelas) {
    await executor
      .update(classes)
      .set({ waliKelas: teacherName })
      .where(eq(classes.namaKelas, newKelas))
      .run();

    // Hapus penugasan WALI_KELAS lama pada kelas ini dari guru lain agar tidak ganda
    const waliCond = userId
      ? and(eq(userRoles.role, "WALI_KELAS"), ne(userRoles.userId, userId))
      : eq(userRoles.role, "WALI_KELAS");

    const otherWaliRows = await executor
      .select({ id: userRoles.id, metadata: userRoles.metadata })
      .from(userRoles)
      .where(waliCond)
      .all();

    const conflictingIds = otherWaliRows
      .filter((row) => parseRoleMetadata(row.metadata).kelas === newKelas)
      .map((row) => row.id);

    if (conflictingIds.length > 0) {
      await executor
        .delete(userRoles)
        .where(inArray(userRoles.id, conflictingIds))
        .run();
    }
  }
}

