import { NextResponse } from "next/server";
import { db } from "@/db";
import {
  extracurriculars,
  extracurricularEnrollments,
  students,
} from "@/db/schema";
import { and, asc, desc, eq, or } from "drizzle-orm";
import { getRequestAuth } from "@/lib/rbac-server";
import { ensureExtracurricularTables } from "@/lib/ekskul-db";
import { getActiveAcademicPeriode } from "@/lib/extracurricular-server";
import { MAX_ACTIVE_EKSKUL_PER_STUDENT } from "@/lib/extracurricular";

export const dynamic = "force-dynamic";

// GET /api/students/me/extracurriculars — Katalog ekskul & keanggotaan/nilai milik siswa login
export async function GET() {
  try {
    const authCtx = await getRequestAuth();
    if (!authCtx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!authCtx.allRoles.includes("SISWA")) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    await ensureExtracurricularTables();

    const username = (authCtx.session.user as Record<string, unknown>)
      ?.username as string | undefined;
    const studentConditions = [eq(students.userId, authCtx.userId)];
    if (username) {
      studentConditions.push(eq(students.nis, username));
    }

    const [student] = await db
      .select({
        id: students.id,
        nis: students.nis,
        namaLengkap: students.namaLengkap,
        kelas: students.kelas,
      })
      .from(students)
      .where(
        studentConditions.length > 1
          ? or(...studentConditions)
          : studentConditions[0]
      )
      .limit(1);

    if (!student) {
      return NextResponse.json(
        { error: "Profil siswa tidak ditemukan" },
        { status: 404 }
      );
    }

    const periode = await getActiveAcademicPeriode();

    const [activeEkskuls, periodEnrollments, studentEnrollments] =
      await Promise.all([
        db
          .select()
          .from(extracurriculars)
          .where(eq(extracurriculars.isActive, true))
          .orderBy(asc(extracurriculars.nama))
          .all(),
        db
          .select({
            extracurricularId: extracurricularEnrollments.extracurricularId,
            status: extracurricularEnrollments.status,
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
        db
          .select({
            id: extracurricularEnrollments.id,
            extracurricularId: extracurricularEnrollments.extracurricularId,
            extracurricularNama: extracurriculars.nama,
            extracurricularKategori: extracurriculars.kategori,
            extracurricularJadwal: extracurriculars.jadwal,
            extracurricularLokasi: extracurriculars.lokasi,
            pembinaNama: extracurriculars.pembinaNama,
            periode: extracurricularEnrollments.periode,
            status: extracurricularEnrollments.status,
            nilaiPredikat: extracurricularEnrollments.nilaiPredikat,
            nilaiAngka: extracurricularEnrollments.nilaiAngka,
            keterangan: extracurricularEnrollments.keterangan,
            disetujuiOleh: extracurricularEnrollments.disetujuiOleh,
            dinilaiOleh: extracurricularEnrollments.dinilaiOleh,
            createdAt: extracurricularEnrollments.createdAt,
            updatedAt: extracurricularEnrollments.updatedAt,
          })
          .from(extracurricularEnrollments)
          .innerJoin(
            extracurriculars,
            eq(extracurricularEnrollments.extracurricularId, extracurriculars.id)
          )
          .where(
            and(
              eq(extracurricularEnrollments.studentId, student.id),
              eq(extracurricularEnrollments.periode, periode)
            )
          )
          .orderBy(desc(extracurricularEnrollments.createdAt))
          .all(),
      ]);

    const approvedCountByEkskul = new Map<string, number>();
    for (const row of periodEnrollments) {
      if (row.status === "Disetujui") {
        approvedCountByEkskul.set(
          row.extracurricularId,
          (approvedCountByEkskul.get(row.extracurricularId) || 0) + 1
        );
      }
    }

    const myByEkskul = new Map(
      studentEnrollments.map((e) => [e.extracurricularId, e])
    );

    const catalog = activeEkskuls.map((e) => {
      const jumlahAnggota = approvedCountByEkskul.get(e.id) || 0;
      const myRecord = myByEkskul.get(e.id);
      const isFull =
        e.kuota !== null && e.kuota !== undefined && jumlahAnggota >= e.kuota;
      return {
        ...e,
        jumlahAnggota,
        isFull,
        myStatus: myRecord?.status || null,
        myEnrollmentId: myRecord?.id || null,
      };
    });

    const activeOrPendingCount = studentEnrollments.filter(
      (e) => e.status === "Disetujui" || e.status === "Menunggu"
    ).length;

    return NextResponse.json({
      student,
      periode,
      maxActiveEkskul: MAX_ACTIVE_EKSKUL_PER_STUDENT,
      activeOrPendingCount,
      myEnrollments: studentEnrollments,
      catalog,
    });
  } catch (err: unknown) {
    console.error("Error GET /api/students/me/extracurriculars:", err);
    return NextResponse.json(
      { error: "Gagal memuat data ekstrakurikuler siswa" },
      { status: 500 }
    );
  }
}
