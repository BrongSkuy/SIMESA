import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import {
  extracurriculars,
  extracurricularEnrollments,
  students,
  teachers,
} from "@/db/schema";
import { user } from "@/db/auth-schema";
import { and, asc, eq } from "drizzle-orm";
import { getRequestAuth } from "@/lib/rbac-server";
import { ensureExtracurricularTables } from "@/lib/ekskul-db";
import {
  getActiveAcademicPeriode,
  getAdvisorAssignedEkskulNames,
} from "@/lib/extracurricular-server";
import {
  EXTRACURRICULAR_CATEGORIES,
  canAdvisorManageExtracurricular,
  type ExtracurricularItem,
} from "@/lib/extracurricular";
import {
  extracurricularCreateSchema,
  parseJsonBody,
} from "@/lib/api-validation";
import { logActivity } from "@/lib/audit-server";

export const dynamic = "force-dynamic";

function parseOptionalKuota(raw: number | string | null | undefined): number | null {
  if (raw === null || raw === undefined || raw === "") return null;
  const num = Number(raw);
  if (!Number.isInteger(num) || num < 1 || num > 500) return Number.NaN;
  return num;
}

// GET /api/extracurriculars — Daftar ekskul + statistik semester aktif (+ daftar pembina untuk Admin)
export async function GET(req: NextRequest) {
  try {
    const authCtx = await getRequestAuth();
    if (!authCtx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!authCtx.access.canViewExtracurricular) {
      return NextResponse.json(
        {
          error:
            "Akses ditolak. Modul ekstrakurikuler hanya untuk Pembina Ekskul, Administrator, dan Kepala Sekolah.",
        },
        { status: 403 }
      );
    }

    await ensureExtracurricularTables();

    const { searchParams } = new URL(req.url);
    const includeArchived = searchParams.get("includeArchived") === "true";
    const periode =
      searchParams.get("periode")?.trim() || (await getActiveAcademicPeriode());

    const [allEkskul, periodEnrollments, assignedNames, teacherUsers] =
      await Promise.all([
        db
          .select()
          .from(extracurriculars)
          .orderBy(asc(extracurriculars.nama))
          .all(),
        db
          .select({
            extracurricularId: extracurricularEnrollments.extracurricularId,
            status: extracurricularEnrollments.status,
            nilaiPredikat: extracurricularEnrollments.nilaiPredikat,
          })
          .from(extracurricularEnrollments)
          .innerJoin(
            students,
            eq(extracurricularEnrollments.studentId, students.id)
          )
          .where(
            and(
              eq(extracurricularEnrollments.periode, periode),
              eq(students.status, "aktif")
            )
          )
          .all(),
        authCtx.access.isAdmin || authCtx.access.isExecutiveReadOnly
          ? Promise.resolve<string[]>([])
          : getAdvisorAssignedEkskulNames(authCtx.userId),
        authCtx.access.canManageExtracurricularMaster
          ? db
              .select({
                userId: teachers.userId,
                namaLengkap: teachers.namaLengkap,
                nip: teachers.nip,
              })
              .from(teachers)
              .where(eq(teachers.status, "aktif"))
              .orderBy(asc(teachers.namaLengkap))
              .all()
          : Promise.resolve([]),
      ]);

    const statsByEkskul = new Map<
      string,
      { anggota: number; menunggu: number; dinilai: number }
    >();
    for (const enr of periodEnrollments) {
      let st = statsByEkskul.get(enr.extracurricularId);
      if (!st) {
        st = { anggota: 0, menunggu: 0, dinilai: 0 };
        statsByEkskul.set(enr.extracurricularId, st);
      }
      if (enr.status === "Disetujui") {
        st.anggota++;
        if (enr.nilaiPredikat && enr.nilaiPredikat.trim()) {
          st.dinilai++;
        }
      } else if (enr.status === "Menunggu") {
        st.menunggu++;
      }
    }

    const isFullScope =
      authCtx.access.isAdmin || authCtx.access.isExecutiveReadOnly;

    const items: ExtracurricularItem[] = allEkskul
      .filter((e) => (includeArchived ? true : e.isActive))
      .filter((e) => {
        if (isFullScope) return true;
        return canAdvisorManageExtracurricular(e, authCtx.userId, assignedNames);
      })
      .map((e) => {
        const st = statsByEkskul.get(e.id) || {
          anggota: 0,
          menunggu: 0,
          dinilai: 0,
        };
        const canManageThis = authCtx.access.isAdmin
          ? true
          : !authCtx.access.isExecutiveReadOnly &&
            canAdvisorManageExtracurricular(e, authCtx.userId, assignedNames);
        return {
          ...e,
          jumlahAnggota: st.anggota,
          jumlahMenunggu: st.menunggu,
          jumlahDinilai: st.dinilai,
          canManageThis,
        };
      });

    return NextResponse.json({
      periode,
      extracurriculars: items,
      advisors: teacherUsers.filter((t) => Boolean(t.userId)),
    });
  } catch (err: unknown) {
    console.error("Error GET /api/extracurriculars:", err);
    return NextResponse.json(
      { error: "Gagal memuat daftar ekstrakurikuler" },
      { status: 500 }
    );
  }
}

// POST /api/extracurriculars — Tambah master ekstrakurikuler (Khusus ADMIN & SUPERADMIN)
export async function POST(req: NextRequest) {
  try {
    const authCtx = await getRequestAuth();
    if (!authCtx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!authCtx.access.canManageExtracurricularMaster) {
      return NextResponse.json(
        {
          error:
            "Akses ditolak. Hanya Administrator atau Superadmin yang dapat menambahkan ekstrakurikuler baru.",
        },
        { status: 403 }
      );
    }

    await ensureExtracurricularTables();

    const parsed = await parseJsonBody(req, extracurricularCreateSchema);
    if (!parsed.success) return parsed.response;
    const data = parsed.data;

    const kuotaParsed = parseOptionalKuota(data.kuota);
    if (Number.isNaN(kuotaParsed)) {
      return NextResponse.json(
        { error: "Kuota anggota harus berupa bilangan bulat antara 1 sampai 500" },
        { status: 400 }
      );
    }

    // Cek duplikasi nama case-insensitive
    const existingAll = await db
      .select({ id: extracurriculars.id, nama: extracurriculars.nama })
      .from(extracurriculars)
      .all();
    const dup = existingAll.find(
      (e) => e.nama.trim().toLowerCase() === data.nama.trim().toLowerCase()
    );
    if (dup) {
      return NextResponse.json(
        { error: `Ekstrakurikuler "${data.nama}" sudah terdaftar.` },
        { status: 409 }
      );
    }

    let resolvedPembinaUserId: string | null = data.pembinaUserId || null;
    let resolvedPembinaNama: string | null = data.pembinaNama || null;

    if (resolvedPembinaUserId) {
      const [uRow] = await db
        .select({ id: user.id, name: user.name })
        .from(user)
        .where(eq(user.id, resolvedPembinaUserId))
        .limit(1);
      if (uRow) {
        resolvedPembinaNama = uRow.name;
      } else {
        resolvedPembinaUserId = null;
      }
    }

    const kategori =
      data.kategori &&
      (EXTRACURRICULAR_CATEGORIES as readonly string[]).includes(data.kategori)
        ? data.kategori
        : data.kategori || "Kepemimpinan dan Sosial";

    const [created] = await db
      .insert(extracurriculars)
      .values({
        nama: data.nama.trim(),
        kategori,
        deskripsi: data.deskripsi || null,
        jadwal: data.jadwal || null,
        lokasi: data.lokasi || null,
        pembinaUserId: resolvedPembinaUserId,
        pembinaNama: resolvedPembinaNama,
        kuota: kuotaParsed,
        isOpenRegistration: data.isOpenRegistration ?? true,
        isActive: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      })
      .returning();

    await logActivity({
      userId: authCtx.userId,
      userName: authCtx.session.user.name || "Administrator",
      userRole: authCtx.primaryRole.toLowerCase(),
      action: "CREATE",
      module: "AKADEMIK_NILAI",
      targetId: created.id,
      targetName: created.nama,
      description: `Menambahkan ekstrakurikuler baru: ${created.nama}${resolvedPembinaNama ? ` (Pembina: ${resolvedPembinaNama})` : ""}`,
      details: {
        kategori: created.kategori,
        kuota: created.kuota,
        pembinaNama: resolvedPembinaNama,
      },
    });

    return NextResponse.json(
      {
        success: true,
        message: `Ekstrakurikuler ${created.nama} berhasil ditambahkan`,
        extracurricular: {
          ...created,
          jumlahAnggota: 0,
          jumlahMenunggu: 0,
          jumlahDinilai: 0,
          canManageThis: true,
        },
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    console.error("Error POST /api/extracurriculars:", err);
    return NextResponse.json(
      { error: "Gagal menambahkan ekstrakurikuler" },
      { status: 500 }
    );
  }
}
