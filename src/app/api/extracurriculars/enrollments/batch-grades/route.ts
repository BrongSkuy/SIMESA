import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import {
  curriculumTargets,
  extracurriculars,
  extracurricularEnrollments,
  studentReportNotes,
} from "@/db/schema";
import { and, eq, inArray } from "drizzle-orm";
import { getRequestAuth } from "@/lib/rbac-server";
import { ensureExtracurricularTables } from "@/lib/ekskul-db";
import {
  canUserManageExtracurricular,
  getActiveAcademicPeriode,
} from "@/lib/extracurricular-server";
import { scoreToEkskulPredicate } from "@/lib/extracurricular";
import {
  PREDICATE_CONFIG_KEY,
  parsePredicateThresholds,
} from "@/lib/erapor-utils";
import {
  enrollmentBatchGradesSchema,
  parseJsonBody,
} from "@/lib/api-validation";
import { logActivity } from "@/lib/audit-server";

export const dynamic = "force-dynamic";

// POST /api/extracurriculars/enrollments/batch-grades — Simpan nilai banyak anggota ekskul sekaligus
export async function POST(req: NextRequest) {
  try {
    const authCtx = await getRequestAuth();
    if (!authCtx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await ensureExtracurricularTables();

    const parsed = await parseJsonBody(req, enrollmentBatchGradesSchema);
    if (!parsed.success) return parsed.response;
    const { extracurricularId, periode: reqPeriode, grades } = parsed.data;

    const [ekskul] = await db
      .select()
      .from(extracurriculars)
      .where(eq(extracurriculars.id, extracurricularId))
      .limit(1);

    if (!ekskul) {
      return NextResponse.json(
        { error: "Data ekstrakurikuler tidak ditemukan" },
        { status: 404 }
      );
    }

    const canManage = await canUserManageExtracurricular(authCtx, ekskul);
    if (!canManage) {
      return NextResponse.json(
        { error: "Anda tidak berwenang menilai anggota ekstrakurikuler ini." },
        { status: 403 }
      );
    }

    const periode = reqPeriode?.trim() || (await getActiveAcademicPeriode());
    const enrollmentIds = grades.map((g) => g.enrollmentId);

    const [validRows, predRowList] = await Promise.all([
      db
        .select({
          id: extracurricularEnrollments.id,
          studentId: extracurricularEnrollments.studentId,
        })
        .from(extracurricularEnrollments)
        .where(
          and(
            eq(extracurricularEnrollments.extracurricularId, extracurricularId),
            eq(extracurricularEnrollments.periode, periode),
            eq(extracurricularEnrollments.status, "Disetujui"),
            inArray(extracurricularEnrollments.id, enrollmentIds)
          )
        )
        .all(),
      db
        .select({ capaianKompetensi: curriculumTargets.capaianKompetensi })
        .from(curriculumTargets)
        .where(eq(curriculumTargets.mapel, PREDICATE_CONFIG_KEY))
        .limit(1),
    ]);

    // Penguncian untuk Pembina bila ada siswa yang E-Rapornya sudah Diterbitkan
    if (!authCtx.access.isAdmin && validRows.length > 0) {
      const targetStudentIds = Array.from(
        new Set(validRows.map((r) => r.studentId))
      );
      const publishedNotes = await db
        .select({ studentId: studentReportNotes.studentId })
        .from(studentReportNotes)
        .where(
          and(
            inArray(studentReportNotes.studentId, targetStudentIds),
            eq(studentReportNotes.periode, periode),
            eq(studentReportNotes.statusRapor, "Diterbitkan")
          )
        )
        .all();

      if (publishedNotes.length > 0) {
        return NextResponse.json(
          {
            error: `Terdapat ${publishedNotes.length} siswa yang E-Rapornya sudah berstatus Diterbitkan. Perubahan nilai ekstrakurikuler pada rapor terbit hanya dapat dilakukan oleh Administrator.`,
          },
          { status: 403 }
        );
      }
    }

    const validIdSet = new Set(validRows.map((r) => r.id));
    const thresholds = parsePredicateThresholds(predRowList[0]?.capaianKompetensi);
    const actorName = authCtx.session.user.name || "Pembina Ekskul";
    const now = Date.now();

    let updatedCount = 0;

    await db.transaction(async (tx) => {
      for (const item of grades) {
        if (!validIdSet.has(item.enrollmentId)) continue;

        let parsedScore: number | null = null;
        if (
          item.nilaiAngka !== undefined &&
          item.nilaiAngka !== null &&
          item.nilaiAngka !== ""
        ) {
          const num = Number(item.nilaiAngka);
          if (!Number.isFinite(num) || num < 0 || num > 100) {
            throw new Error("Nilai angka ekskul harus berada di antara 0 sampai 100");
          }
          parsedScore = Number(num.toFixed(2));
        }

        const resolvedPredikat =
          item.nilaiPredikat && item.nilaiPredikat.trim()
            ? item.nilaiPredikat.trim()
            : parsedScore !== null
              ? scoreToEkskulPredicate(parsedScore, thresholds)
              : null;

        await tx
          .update(extracurricularEnrollments)
          .set({
            nilaiPredikat: resolvedPredikat,
            nilaiAngka: parsedScore,
            keterangan: item.keterangan?.trim() || null,
            dinilaiOleh: resolvedPredikat ? actorName : null,
            dinilaiAt: resolvedPredikat ? now : null,
            updatedAt: now,
          })
          .where(eq(extracurricularEnrollments.id, item.enrollmentId));

        updatedCount++;
      }
    });

    await logActivity({
      userId: authCtx.userId,
      userName: actorName,
      userRole: authCtx.primaryRole.toLowerCase(),
      action: "UPDATE",
      module: "AKADEMIK_NILAI",
      targetId: ekskul.id,
      targetName: ekskul.nama,
      description: `Menyimpan nilai ekstrakurikuler ${ekskul.nama} untuk ${updatedCount} anggota (${periode})`,
      details: {
        extracurricularId: ekskul.id,
        periode,
        updatedCount,
      },
    });

    return NextResponse.json({
      success: true,
      updatedCount,
      message: `Berhasil menyimpan nilai untuk ${updatedCount} anggota ${ekskul.nama}. Nilai otomatis masuk ke E-Rapor siswa.`,
    });
  } catch (err: unknown) {
    console.error("Error POST /api/extracurriculars/enrollments/batch-grades:", err);
    const msg =
      err instanceof Error ? err.message : "Gagal menyimpan nilai ekstrakurikuler";
    return NextResponse.json({ error: msg }, { status: 400 });
  }
}
