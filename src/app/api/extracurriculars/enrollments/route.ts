import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import {
  extracurriculars,
  extracurricularEnrollments,
  students,
} from "@/db/schema";
import { and, asc, desc, eq, inArray, or } from "drizzle-orm";
import { getRequestAuth } from "@/lib/rbac-server";
import { ensureExtracurricularTables } from "@/lib/ekskul-db";
import {
  canUserManageExtracurricular,
  getActiveAcademicPeriode,
  getAdvisorAssignedEkskulNames,
} from "@/lib/extracurricular-server";
import {
  MAX_ACTIVE_EKSKUL_PER_STUDENT,
  canAdvisorManageExtracurricular,
  type EnrollmentStatus,
  type ExtracurricularEnrollmentItem,
} from "@/lib/extracurricular";
import {
  enrollmentCreateSchema,
  parseJsonBody,
} from "@/lib/api-validation";
import { logActivity } from "@/lib/audit-server";

export const dynamic = "force-dynamic";

// GET /api/extracurriculars/enrollments — Daftar pendaftar, anggota, dan nilai per periode
export async function GET(req: NextRequest) {
  try {
    const authCtx = await getRequestAuth();
    if (!authCtx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!authCtx.access.canViewExtracurricular) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    await ensureExtracurricularTables();

    const { searchParams } = new URL(req.url);
    const extracurricularId = searchParams.get("extracurricularId") || undefined;
    const statusFilter = searchParams.get("status") || undefined;
    const periode =
      searchParams.get("periode")?.trim() || (await getActiveAcademicPeriode());

    const isFullScope =
      authCtx.access.isAdmin || authCtx.access.isExecutiveReadOnly;

    let allowedEkskulIds: string[] | null = null;
    if (!isFullScope) {
      const [allEkskul, assignedNames] = await Promise.all([
        db
          .select({
            id: extracurriculars.id,
            nama: extracurriculars.nama,
            pembinaUserId: extracurriculars.pembinaUserId,
          })
          .from(extracurriculars)
          .all(),
        getAdvisorAssignedEkskulNames(authCtx.userId),
      ]);
      allowedEkskulIds = allEkskul
        .filter((e) =>
          canAdvisorManageExtracurricular(e, authCtx.userId, assignedNames)
        )
        .map((e) => e.id);

      if (allowedEkskulIds.length === 0) {
        return NextResponse.json({ periode, enrollments: [] });
      }
      if (extracurricularId && !allowedEkskulIds.includes(extracurricularId)) {
        return NextResponse.json(
          { error: "Anda tidak memiliki wewenang pada ekstrakurikuler tersebut." },
          { status: 403 }
        );
      }
    }

    const conditions = [eq(extracurricularEnrollments.periode, periode)];
    if (extracurricularId && extracurricularId !== "all") {
      conditions.push(
        eq(extracurricularEnrollments.extracurricularId, extracurricularId)
      );
    } else if (allowedEkskulIds) {
      conditions.push(
        inArray(extracurricularEnrollments.extracurricularId, allowedEkskulIds)
      );
    }
    if (statusFilter && statusFilter !== "all") {
      conditions.push(
        eq(extracurricularEnrollments.status, statusFilter as EnrollmentStatus)
      );
    }

    const rows = await db
      .select({
        id: extracurricularEnrollments.id,
        extracurricularId: extracurricularEnrollments.extracurricularId,
        extracurricularNama: extracurriculars.nama,
        extracurricularKategori: extracurriculars.kategori,
        extracurricularJadwal: extracurriculars.jadwal,
        extracurricularLokasi: extracurriculars.lokasi,
        pembinaNama: extracurriculars.pembinaNama,
        studentId: extracurricularEnrollments.studentId,
        studentName: students.namaLengkap,
        studentNis: students.nis,
        studentKelas: students.kelas,
        periode: extracurricularEnrollments.periode,
        status: extracurricularEnrollments.status,
        nilaiPredikat: extracurricularEnrollments.nilaiPredikat,
        nilaiAngka: extracurricularEnrollments.nilaiAngka,
        keterangan: extracurricularEnrollments.keterangan,
        disetujuiOleh: extracurricularEnrollments.disetujuiOleh,
        disetujuiAt: extracurricularEnrollments.disetujuiAt,
        dinilaiOleh: extracurricularEnrollments.dinilaiOleh,
        dinilaiAt: extracurricularEnrollments.dinilaiAt,
        createdAt: extracurricularEnrollments.createdAt,
        updatedAt: extracurricularEnrollments.updatedAt,
      })
      .from(extracurricularEnrollments)
      .innerJoin(
        extracurriculars,
        eq(extracurricularEnrollments.extracurricularId, extracurriculars.id)
      )
      .innerJoin(students, eq(extracurricularEnrollments.studentId, students.id))
      .where(and(...conditions))
      .orderBy(
        asc(extracurriculars.nama),
        asc(students.kelas),
        asc(students.namaLengkap),
        desc(extracurricularEnrollments.createdAt)
      )
      .all();

    return NextResponse.json({
      periode,
      enrollments: rows as ExtracurricularEnrollmentItem[],
    });
  } catch (err: unknown) {
    console.error("Error GET /api/extracurriculars/enrollments:", err);
    return NextResponse.json(
      { error: "Gagal memuat daftar keanggotaan ekstrakurikuler" },
      { status: 500 }
    );
  }
}

// POST /api/extracurriculars/enrollments — Siswa mendaftar (Menunggu) atau Admin/Pembina menambah anggota langsung (Disetujui)
export async function POST(req: NextRequest) {
  try {
    const authCtx = await getRequestAuth();
    if (!authCtx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await ensureExtracurricularTables();

    const parsed = await parseJsonBody(req, enrollmentCreateSchema);
    if (!parsed.success) return parsed.response;
    const { extracurricularId, studentId: requestedStudentId, periode: reqPeriode } =
      parsed.data;

    const [ekskul] = await db
      .select()
      .from(extracurriculars)
      .where(eq(extracurriculars.id, extracurricularId))
      .limit(1);

    if (!ekskul || !ekskul.isActive) {
      return NextResponse.json(
        { error: "Ekstrakurikuler tidak ditemukan atau sudah tidak aktif." },
        { status: 404 }
      );
    }

    const periode = reqPeriode?.trim() || (await getActiveAcademicPeriode());
    const isStaffManager = await canUserManageExtracurricular(authCtx, ekskul);
    const isStudentRole = authCtx.allRoles.includes("SISWA") && !isStaffManager;

    if (!isStaffManager && !isStudentRole) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // Tentukan siswa target
    let targetStudent:
      | { id: string; namaLengkap: string; nis: string; kelas: string }
      | undefined;

    if (isStudentRole) {
      if (!ekskul.isOpenRegistration) {
        return NextResponse.json(
          { error: `Pendaftaran untuk ekstrakurikuler ${ekskul.nama} sedang ditutup.` },
          { status: 400 }
        );
      }

      const username = (authCtx.session.user as Record<string, unknown>)
        ?.username as string | undefined;
      const studentConditions = [eq(students.userId, authCtx.userId)];
      if (username) {
        studentConditions.push(eq(students.nis, username));
      }
      const [ownStudent] = await db
        .select({
          id: students.id,
          namaLengkap: students.namaLengkap,
          nis: students.nis,
          kelas: students.kelas,
        })
        .from(students)
        .where(
          studentConditions.length > 1
            ? or(...studentConditions)
            : studentConditions[0]
        )
        .limit(1);

      if (!ownStudent) {
        return NextResponse.json(
          { error: "Profil siswa tidak ditemukan." },
          { status: 404 }
        );
      }
      targetStudent = ownStudent;
    } else {
      if (!requestedStudentId) {
        return NextResponse.json(
          { error: "Silakan pilih siswa yang akan ditambahkan." },
          { status: 400 }
        );
      }
      const [found] = await db
        .select({
          id: students.id,
          namaLengkap: students.namaLengkap,
          nis: students.nis,
          kelas: students.kelas,
          status: students.status,
        })
        .from(students)
        .where(eq(students.id, requestedStudentId))
        .limit(1);

      if (!found) {
        return NextResponse.json(
          { error: "Data siswa tidak ditemukan." },
          { status: 404 }
        );
      }
      if (found.status !== "aktif") {
        return NextResponse.json(
          {
            error:
              "Siswa berstatus nonaktif tidak dapat ditambahkan ke ekstrakurikuler.",
          },
          { status: 400 }
        );
      }
      targetStudent = found;
    }

    // Cek seluruh pendaftaran siswa pada semester aktif + cek kuota ekskul
    const [studentPeriodRows, ekskulPeriodRows] = await Promise.all([
      db
        .select()
        .from(extracurricularEnrollments)
        .where(
          and(
            eq(extracurricularEnrollments.studentId, targetStudent.id),
            eq(extracurricularEnrollments.periode, periode)
          )
        )
        .all(),
      db
        .select({
          id: extracurricularEnrollments.id,
          status: extracurricularEnrollments.status,
        })
        .from(extracurricularEnrollments)
        .innerJoin(
          students,
          eq(extracurricularEnrollments.studentId, students.id)
        )
        .where(
          and(
            eq(extracurricularEnrollments.extracurricularId, ekskul.id),
            eq(extracurricularEnrollments.periode, periode),
            eq(students.status, "aktif")
          )
        )
        .all(),
    ]);

    const existingSameEkskul = studentPeriodRows.find(
      (r) => r.extracurricularId === ekskul.id
    );
    if (
      existingSameEkskul &&
      (existingSameEkskul.status === "Menunggu" ||
        existingSameEkskul.status === "Disetujui")
    ) {
      return NextResponse.json(
        {
          error:
            existingSameEkskul.status === "Disetujui"
              ? `${targetStudent.namaLengkap} sudah terdaftar aktif di ${ekskul.nama}.`
              : `${targetStudent.namaLengkap} sudah mengajukan pendaftaran untuk ${ekskul.nama} dan sedang menunggu persetujuan.`,
        },
        { status: 409 }
      );
    }

    // Batas maksimal ekskul aktif/menunggu untuk pendaftaran siswa mandiri
    if (isStudentRole) {
      const activeCount = studentPeriodRows.filter(
        (r) => r.status === "Menunggu" || r.status === "Disetujui"
      ).length;
      if (activeCount >= MAX_ACTIVE_EKSKUL_PER_STUDENT) {
        return NextResponse.json(
          {
            error: `Maksimal ${MAX_ACTIVE_EKSKUL_PER_STUDENT} ekstrakurikuler aktif atau menunggu persetujuan dalam satu semester.`,
          },
          { status: 400 }
        );
      }
    }

    // Cek kuota anggota aktif
    if (ekskul.kuota !== null && ekskul.kuota !== undefined) {
      const approvedCount = ekskulPeriodRows.filter(
        (r) => r.status === "Disetujui"
      ).length;
      if (approvedCount >= ekskul.kuota) {
        return NextResponse.json(
          {
            error: `Kuota anggota ${ekskul.nama} sudah penuh (${approvedCount} dari ${ekskul.kuota} siswa).`,
          },
          { status: 400 }
        );
      }
    }

    const now = Date.now();
    const nextStatus: EnrollmentStatus = isStaffManager ? "Disetujui" : "Menunggu";
    const actorName = authCtx.session.user.name || "Pengguna";

    let savedRow;
    if (existingSameEkskul) {
      // Daftar ulang bila sebelumnya Ditolak atau Keluar — bersihkan sisa nilai lama
      const [updated] = await db
        .update(extracurricularEnrollments)
        .set({
          status: nextStatus,
          nilaiPredikat: null,
          nilaiAngka: null,
          keterangan: null,
          dinilaiOleh: null,
          dinilaiAt: null,
          disetujuiOleh: isStaffManager ? actorName : null,
          disetujuiAt: isStaffManager ? now : null,
          updatedAt: now,
        })
        .where(eq(extracurricularEnrollments.id, existingSameEkskul.id))
        .returning();
      savedRow = updated;
    } else {
      const [inserted] = await db
        .insert(extracurricularEnrollments)
        .values({
          extracurricularId: ekskul.id,
          studentId: targetStudent.id,
          periode,
          status: nextStatus,
          disetujuiOleh: isStaffManager ? actorName : null,
          disetujuiAt: isStaffManager ? now : null,
          createdAt: now,
          updatedAt: now,
        })
        .returning();
      savedRow = inserted;
    }

    await logActivity({
      userId: authCtx.userId,
      userName: actorName,
      userRole: authCtx.primaryRole.toLowerCase(),
      action: isStaffManager ? "APPROVE" : "CREATE",
      module: "AKADEMIK_NILAI",
      targetId: targetStudent.id,
      targetName: targetStudent.namaLengkap,
      description: isStaffManager
        ? `Menambahkan ${targetStudent.namaLengkap} sebagai anggota aktif ekstrakurikuler ${ekskul.nama}`
        : `${targetStudent.namaLengkap} mendaftar ekstrakurikuler ${ekskul.nama} (${periode})`,
      details: {
        enrollmentId: savedRow.id,
        extracurricularId: ekskul.id,
        extracurricularNama: ekskul.nama,
        status: nextStatus,
      },
    });

    return NextResponse.json(
      {
        success: true,
        message: isStaffManager
          ? `${targetStudent.namaLengkap} berhasil ditambahkan ke ${ekskul.nama}`
          : `Pendaftaran ke ${ekskul.nama} berhasil dikirim dan menunggu persetujuan pembina`,
        enrollment: {
          ...savedRow,
          extracurricularNama: ekskul.nama,
          extracurricularKategori: ekskul.kategori,
          extracurricularJadwal: ekskul.jadwal,
          extracurricularLokasi: ekskul.lokasi,
          pembinaNama: ekskul.pembinaNama,
          studentName: targetStudent.namaLengkap,
          studentNis: targetStudent.nis,
          studentKelas: targetStudent.kelas,
        },
      },
      { status: 201 }
    );
  } catch (err: unknown) {
    console.error("Error POST /api/extracurriculars/enrollments:", err);
    return NextResponse.json(
      { error: "Gagal memproses pendaftaran ekstrakurikuler" },
      { status: 500 }
    );
  }
}
