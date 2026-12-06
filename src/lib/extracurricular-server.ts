import { db } from "@/db";
import {
  academicYears,
  extracurriculars,
  extracurricularEnrollments,
} from "@/db/schema";
import { userRoles } from "@/db/auth-schema";
import { and, eq, inArray } from "drizzle-orm";
import { DEFAULT_PERIODE } from "@/lib/utils";
import { ensureExtracurricularTables } from "@/lib/ekskul-db";
import { canAdvisorManageExtracurricular } from "@/lib/extracurricular";
import type { EraporEkskulItem } from "@/lib/erapor-utils";
import type { RequestAuthContext } from "@/lib/rbac-server";

/**
 * Mengambil string periode semester aktif (mis. "2025/2026-Genap").
 */
export async function getActiveAcademicPeriode(): Promise<string> {
  const [activeYear] = await db
    .select({
      tahunAjaran: academicYears.tahunAjaran,
      semester: academicYears.semester,
    })
    .from(academicYears)
    .where(eq(academicYears.isActive, true))
    .limit(1);

  return activeYear
    ? `${activeYear.tahunAjaran}-${activeYear.semester}`
    : DEFAULT_PERIODE;
}

/**
 * Membaca daftar nama ekskul yang tercatat pada metadata role PEMBINA_EKSKUL milik user.
 */
export async function getAdvisorAssignedEkskulNames(
  userId: string
): Promise<string[]> {
  const rows = await db
    .select({ metadata: userRoles.metadata })
    .from(userRoles)
    .where(
      and(
        eq(userRoles.userId, userId),
        eq(userRoles.role, "PEMBINA_EKSKUL")
      )
    )
    .all();

  const names: string[] = [];
  for (const row of rows) {
    if (!row.metadata) continue;
    try {
      const parsed = JSON.parse(row.metadata);
      if (typeof parsed?.ekskul === "string" && parsed.ekskul.trim()) {
        names.push(parsed.ekskul.trim());
      }
    } catch {
      // ignore invalid metadata JSON
    }
  }
  return names;
}

/**
 * Memverifikasi apakah user berwenang mengelola anggota & nilai pada ekskul tertentu.
 * - ADMIN / SUPERADMIN: selalu boleh untuk seluruh ekskul.
 * - PEMBINA_EKSKUL: hanya untuk ekskul yang dibinanya.
 */
export async function canUserManageExtracurricular(
  authCtx: RequestAuthContext,
  ekskul: { nama: string; pembinaUserId?: string | null }
): Promise<boolean> {
  if (authCtx.access.isAdmin) return true;
  if (!authCtx.access.canManageExtracurricularMembers) return false;
  const assignedNames = await getAdvisorAssignedEkskulNames(authCtx.userId);
  return canAdvisorManageExtracurricular(ekskul, authCtx.userId, assignedNames);
}

/**
 * Mengambil peta `studentId -> EraporEkskulItem[]` berisi seluruh ekskul berstatus Disetujui
 * milik siswa pada periode semester aktif untuk integrasi otomatis ke E-Rapor & PDF.
 */
export async function getApprovedStudentEkskulMapForPeriod(
  studentIds: readonly string[],
  periode: string
): Promise<Map<string, EraporEkskulItem[]>> {
  const map = new Map<string, EraporEkskulItem[]>();
  if (studentIds.length === 0) return map;

  await ensureExtracurricularTables();

  const rows = await db
    .select({
      studentId: extracurricularEnrollments.studentId,
      ekskulNama: extracurriculars.nama,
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
        inArray(extracurricularEnrollments.studentId, [...studentIds]),
        eq(extracurricularEnrollments.periode, periode),
        eq(extracurricularEnrollments.status, "Disetujui")
      )
    )
    .all();

  rows.sort((a, b) => a.ekskulNama.localeCompare(b.ekskulNama, "id"));

  for (const row of rows) {
    let list = map.get(row.studentId);
    if (!list) {
      list = [];
      map.set(row.studentId, list);
    }
    list.push({
      nama: row.ekskulNama.trim(),
      nilai: row.nilaiPredikat?.trim() || "-",
      keterangan:
        row.keterangan?.trim() ||
        (row.nilaiPredikat?.trim()
          ? `Aktif mengikuti kegiatan ${row.ekskulNama.trim()}.`
          : "Anggota aktif (menunggu penilaian pembina)."),
    });
  }

  return map;
}
