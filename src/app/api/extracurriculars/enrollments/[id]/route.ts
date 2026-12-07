import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import {
  curriculumTargets,
  extracurriculars,
  extracurricularEnrollments,
  studentReportNotes,
  students,
} from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { getRequestAuth } from "@/lib/rbac-server";
import { ensureExtracurricularTables } from "@/lib/ekskul-db";
import { canUserManageExtracurricular } from "@/lib/extracurricular-server";
import { scoreToEkskulPredicate } from "@/lib/extracurricular";
import {
  PREDICATE_CONFIG_KEY,
  parsePredicateThresholds,
} from "@/lib/erapor-utils";
import {
  enrollmentPatchSchema,
  parseJsonBody,
} from "@/lib/api-validation";
import { logActivity } from "@/lib/audit-server";

export const dynamic = "force-dynamic";

interface Params {
  params: Promise<{ id: string }>;
}

// PATCH /api/extracurriculars/enrollments/[id] — Setujui/Tolak anggota atau input/update nilai ekskul
export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const authCtx = await getRequestAuth();
    if (!authCtx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await ensureExtracurricularTables();
    const { id } = await params;

    const [existing] = await db
      .select({
        enrollment: extracurricularEnrollments,
        ekskul: extracurriculars,
        studentName: students.namaLengkap,
        studentKelas: students.kelas,
      })
      .from(extracurricularEnrollments)
      .innerJoin(
        extracurriculars,
        eq(extracurricularEnrollments.extracurricularId, extracurriculars.id)
      )
      .innerJoin(students, eq(extracurricularEnrollments.studentId, students.id))
      .where(eq(extracurricularEnrollments.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: "Data keanggotaan ekstrakurikuler tidak ditemukan" },
        { status: 404 }
      );
    }

    const canManage = await canUserManageExtracurricular(
      authCtx,
      existing.ekskul
    );
    if (!canManage) {
      return NextResponse.json(
        { error: "Anda tidak berwenang mengelola anggota ekstrakurikuler ini." },
        { status: 403 }
      );
    }

    const parsed = await parseJsonBody(req, enrollmentPatchSchema);
    if (!parsed.success) return parsed.response;
    const data = parsed.data;

    // Penguncian untuk Pembina bila E-Rapor siswa sudah Diterbitkan (Admin/Superadmin tetap bisa revisi)
    if (!authCtx.access.isAdmin) {
      const [reportNote] = await db
        .select({ statusRapor: studentReportNotes.statusRapor })
        .from(studentReportNotes)
        .where(
          and(
            eq(studentReportNotes.studentId, existing.enrollment.studentId),
            eq(studentReportNotes.periode, existing.enrollment.periode)
          )
        )
        .limit(1);

      if (reportNote?.statusRapor === "Diterbitkan") {
        return NextResponse.json(
          {
            error:
              "E-Rapor siswa ini sudah berstatus Diterbitkan. Perubahan nilai atau status ekstrakurikuler hanya dapat dilakukan oleh Administrator.",
          },
          { status: 403 }
        );
      }
    }

    const now = Date.now();
    const actorName = authCtx.session.user.name || "Pembina Ekskul";
    const updatePayload: Partial<typeof extracurricularEnrollments.$inferInsert> = {
      updatedAt: now,
    };

    // Validasi kuota jika baru disetujui dari status selain Disetujui
    if (
      data.status === "Disetujui" &&
      existing.enrollment.status !== "Disetujui" &&
      existing.ekskul.kuota !== null &&
      existing.ekskul.kuota !== undefined
    ) {
      const approvedRows = await db
        .select({ id: extracurricularEnrollments.id })
        .from(extracurricularEnrollments)
        .innerJoin(
          students,
          eq(extracurricularEnrollments.studentId, students.id)
        )
        .where(
          and(
            eq(extracurricularEnrollments.extracurricularId, existing.ekskul.id),
            eq(extracurricularEnrollments.periode, existing.enrollment.periode),
            eq(extracurricularEnrollments.status, "Disetujui"),
            eq(students.status, "aktif")
          )
        )
        .all();

      if (approvedRows.length >= existing.ekskul.kuota) {
        return NextResponse.json(
          {
            error: `Kuota anggota ${existing.ekskul.nama} sudah penuh (${approvedRows.length} dari ${existing.ekskul.kuota}).`,
          },
          { status: 400 }
        );
      }
    }

    if (data.status !== undefined) {
      updatePayload.status = data.status;
      if (data.status === "Disetujui") {
        updatePayload.disetujuiOleh = actorName;
        updatePayload.disetujuiAt = now;
      }
    }

    let parsedScore: number | null | undefined = undefined;
    if (data.nilaiAngka !== undefined) {
      if (data.nilaiAngka === null || data.nilaiAngka === "") {
        parsedScore = null;
      } else {
        const num = Number(data.nilaiAngka);
        if (!Number.isFinite(num) || num < 0 || num > 100) {
          return NextResponse.json(
            { error: "Nilai angka ekskul harus berada di antara 0 sampai 100" },
            { status: 400 }
          );
        }
        parsedScore = Number(num.toFixed(2));
      }
      updatePayload.nilaiAngka = parsedScore;
    }

    if (data.nilaiPredikat !== undefined) {
      updatePayload.nilaiPredikat = data.nilaiPredikat || null;
      updatePayload.dinilaiOleh = data.nilaiPredikat ? actorName : null;
      updatePayload.dinilaiAt = data.nilaiPredikat ? now : null;
    } else if (parsedScore !== undefined && parsedScore !== null) {
      // Otomatis konversi angka ke predikat memakai skala predikat sekolah
      const [predRow] = await db
        .select({ capaianKompetensi: curriculumTargets.capaianKompetensi })
        .from(curriculumTargets)
        .where(eq(curriculumTargets.mapel, PREDICATE_CONFIG_KEY))
        .limit(1);
      const thresholds = parsePredicateThresholds(predRow?.capaianKompetensi);
      updatePayload.nilaiPredikat = scoreToEkskulPredicate(parsedScore, thresholds);
      updatePayload.dinilaiOleh = actorName;
      updatePayload.dinilaiAt = now;
    }

    if (data.keterangan !== undefined) {
      updatePayload.keterangan = data.keterangan || null;
      if (data.keterangan && !updatePayload.dinilaiOleh && !existing.enrollment.dinilaiOleh) {
        updatePayload.dinilaiOleh = actorName;
        updatePayload.dinilaiAt = now;
      }
    }

    const [updated] = await db
      .update(extracurricularEnrollments)
      .set(updatePayload)
      .where(eq(extracurricularEnrollments.id, id))
      .returning();

    const actionType =
      data.status === "Disetujui" || data.status === "Ditolak"
        ? "APPROVE"
        : "UPDATE";

    await logActivity({
      userId: authCtx.userId,
      userName: actorName,
      userRole: authCtx.primaryRole.toLowerCase(),
      action: actionType,
      module: "AKADEMIK_NILAI",
      targetId: existing.enrollment.studentId,
      targetName: existing.studentName,
      description:
        data.status !== undefined
          ? `Mengubah status keanggotaan ${existing.studentName} di ekskul ${existing.ekskul.nama} menjadi ${data.status}`
          : `Memperbarui nilai ekstrakurikuler ${existing.ekskul.nama} untuk ${existing.studentName} (${updated.nilaiPredikat || "Belum dinilai"})`,
      details: {
        enrollmentId: id,
        extracurricularNama: existing.ekskul.nama,
        status: updated.status,
        nilaiPredikat: updated.nilaiPredikat,
      },
    });

    return NextResponse.json({
      success: true,
      message:
        data.status === "Disetujui"
          ? `${existing.studentName} disetujui menjadi anggota ${existing.ekskul.nama}`
          : data.status === "Ditolak"
            ? `Pendaftaran ${existing.studentName} ditolak`
            : `Data keanggotaan dan nilai ${existing.studentName} berhasil disimpan`,
      enrollment: updated,
    });
  } catch (err: unknown) {
    console.error("Error PATCH /api/extracurriculars/enrollments/[id]:", err);
    return NextResponse.json(
      { error: "Gagal memperbarui keanggotaan ekstrakurikuler" },
      { status: 500 }
    );
  }
}

// DELETE /api/extracurriculars/enrollments/[id] — Siswa batal daftar (saat Menunggu) atau Admin/Pembina hapus anggota
export async function DELETE(_req: NextRequest, { params }: Params) {
  try {
    const authCtx = await getRequestAuth();
    if (!authCtx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await ensureExtracurricularTables();
    const { id } = await params;

    const [existing] = await db
      .select({
        enrollment: extracurricularEnrollments,
        ekskul: extracurriculars,
        studentName: students.namaLengkap,
        studentUserId: students.userId,
        studentNis: students.nis,
      })
      .from(extracurricularEnrollments)
      .innerJoin(
        extracurriculars,
        eq(extracurricularEnrollments.extracurricularId, extracurriculars.id)
      )
      .innerJoin(students, eq(extracurricularEnrollments.studentId, students.id))
      .where(eq(extracurricularEnrollments.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: "Data keanggotaan tidak ditemukan" },
        { status: 404 }
      );
    }

    const canManage = await canUserManageExtracurricular(
      authCtx,
      existing.ekskul
    );

    if (!canManage) {
      // Cek apakah siswa membatalkan pendaftaran miliknya sendiri yang masih Menunggu
      const username = (authCtx.session.user as Record<string, unknown>)
        ?.username as string | undefined;
      const isOwnStudent =
        authCtx.allRoles.includes("SISWA") &&
        (existing.studentUserId === authCtx.userId ||
          (Boolean(username) && existing.studentNis === username));

      if (!isOwnStudent) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      if (existing.enrollment.status !== "Menunggu") {
        return NextResponse.json(
          {
            error:
              "Pendaftaran yang sudah disetujui hanya dapat dibatalkan oleh Pembina Ekskul atau Administrator.",
          },
          { status: 400 }
        );
      }
    }

    if (canManage && !authCtx.access.isAdmin && existing.enrollment.status === "Disetujui") {
      const [reportNote] = await db
        .select({ statusRapor: studentReportNotes.statusRapor })
        .from(studentReportNotes)
        .where(
          and(
            eq(studentReportNotes.studentId, existing.enrollment.studentId),
            eq(studentReportNotes.periode, existing.enrollment.periode)
          )
        )
        .limit(1);

      if (reportNote?.statusRapor === "Diterbitkan") {
        return NextResponse.json(
          {
            error:
              "E-Rapor siswa ini sudah berstatus Diterbitkan. Penghapusan keanggotaan hanya dapat dilakukan oleh Administrator.",
          },
          { status: 403 }
        );
      }
    }

    await db
      .delete(extracurricularEnrollments)
      .where(eq(extracurricularEnrollments.id, id));

    await logActivity({
      userId: authCtx.userId,
      userName: authCtx.session.user.name || "Pengguna",
      userRole: authCtx.primaryRole.toLowerCase(),
      action: "DELETE",
      module: "AKADEMIK_NILAI",
      targetId: existing.enrollment.studentId,
      targetName: existing.studentName,
      description: canManage
        ? `Menghapus keanggotaan ${existing.studentName} dari ekstrakurikuler ${existing.ekskul.nama}`
        : `${existing.studentName} membatalkan pendaftaran ekstrakurikuler ${existing.ekskul.nama}`,
      details: {
        enrollmentId: id,
        extracurricularNama: existing.ekskul.nama,
      },
    });

    return NextResponse.json({
      success: true,
      message: canManage
        ? `Keanggotaan ${existing.studentName} berhasil dihapus`
        : `Pendaftaran ekstrakurikuler ${existing.ekskul.nama} dibatalkan`,
    });
  } catch (err: unknown) {
    console.error("Error DELETE /api/extracurriculars/enrollments/[id]:", err);
    return NextResponse.json(
      { error: "Gagal menghapus data keanggotaan" },
      { status: 500 }
    );
  }
}
