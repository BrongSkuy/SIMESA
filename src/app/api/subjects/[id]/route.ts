import { NextRequest, NextResponse } from "next/server";
import { parseJsonBody, subjectUpdateSchema } from "@/lib/api-validation";
import { db } from "@/db";
import {
  subjects,
  teachers,
  attendance,
  spkScores,
  spkGradingCategories,
  curriculumTargets,
  lmsMaterials,
  lmsAssignments,
  teacherEvaluationReceipts,
  teacherEvaluationResponses,
} from "@/db/schema";
import { and, eq, inArray } from "drizzle-orm";
import { getRequestAuth } from "@/lib/rbac-server";
import { ensureLmsTables } from "@/lib/lms-db";
import { ensureEvaluationTables } from "@/lib/evaluations-db";

// PUT /api/subjects/[id] — update subject and cascade rename across attendance & scores
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canEditSubjects) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;
  const parsed = await parseJsonBody(request, subjectUpdateSchema);
  if (!parsed.success) return parsed.response;
  const body = parsed.data;
  const namaMapel = body.namaMapel;

  try {
    await Promise.all([ensureLmsTables(), ensureEvaluationTables()]);
    const updated = await db.transaction(async (tx) => {
      const [oldSubject] = await tx
        .select()
        .from(subjects)
        .where(eq(subjects.id, id))
        .all();

      if (!oldSubject) {
        throw new Error("NOT_FOUND");
      }

      if (oldSubject.namaMapel.toLowerCase() !== namaMapel.toLowerCase()) {
        const allSubjects = await tx.select().from(subjects).all();
        const duplicate = allSubjects.find(
          (s) =>
            s.id !== id &&
            s.namaMapel.toLowerCase().trim() === namaMapel.toLowerCase()
        );
        if (duplicate) {
          throw new Error("DUPLICATE_SUBJECT");
        }
      }

      const [updatedRow] = await tx
        .update(subjects)
        .set({
          namaMapel,
          teacherId: body.teacherId || null,
          kelasDiampu: body.kelasDiampu || null,
        })
        .where(eq(subjects.id, id))
        .returning();

      // Sync subject rename across attendance, spkScores, and spkGradingCategories
      if (oldSubject.namaMapel !== namaMapel) {
        await tx
          .update(attendance)
          .set({ mapel: namaMapel })
          .where(eq(attendance.mapel, oldSubject.namaMapel))
          .run();

        await tx
          .update(spkScores)
          .set({ mapel: namaMapel })
          .where(eq(spkScores.mapel, oldSubject.namaMapel))
          .run();

        await tx
          .update(spkGradingCategories)
          .set({ mapel: namaMapel })
          .where(eq(spkGradingCategories.mapel, oldSubject.namaMapel))
          .run();

        await tx
          .update(curriculumTargets)
          .set({ mapel: namaMapel })
          .where(eq(curriculumTargets.mapel, oldSubject.namaMapel))
          .run();

        await tx
          .update(lmsMaterials)
          .set({ mapel: namaMapel })
          .where(eq(lmsMaterials.mapel, oldSubject.namaMapel))
          .run();

        await tx
          .update(lmsAssignments)
          .set({ mapel: namaMapel })
          .where(eq(lmsAssignments.mapel, oldSubject.namaMapel))
          .run();

        await tx
          .update(teacherEvaluationReceipts)
          .set({ mapel: namaMapel })
          .where(eq(teacherEvaluationReceipts.mapel, oldSubject.namaMapel))
          .run();

        await tx
          .update(teacherEvaluationResponses)
          .set({ mapel: namaMapel })
          .where(eq(teacherEvaluationResponses.mapel, oldSubject.namaMapel))
          .run();
      }

      // Sync teacher reassignment on LMS materials & assignments for this subject
      const nextTeacherId = body.teacherId || null;
      if ((oldSubject.teacherId || null) !== nextTeacherId) {
        let nextTeacherName: string | null = null;
        if (nextTeacherId) {
          const [newTeacher] = await tx
            .select({ namaLengkap: teachers.namaLengkap })
            .from(teachers)
            .where(eq(teachers.id, nextTeacherId))
            .limit(1);
          nextTeacherName = newTeacher?.namaLengkap ?? null;
        }

        const kelasTokens = (body.kelasDiampu || oldSubject.kelasDiampu || "")
          .split(",")
          .map((k) => k.trim())
          .filter(Boolean);

        const matWhere =
          kelasTokens.length > 0
            ? and(
                eq(lmsMaterials.mapel, namaMapel),
                inArray(lmsMaterials.kelas, kelasTokens)
              )
            : eq(lmsMaterials.mapel, namaMapel);

        const asgWhere =
          kelasTokens.length > 0
            ? and(
                eq(lmsAssignments.mapel, namaMapel),
                inArray(lmsAssignments.kelas, kelasTokens)
              )
            : eq(lmsAssignments.mapel, namaMapel);

        await tx
          .update(lmsMaterials)
          .set({
            teacherId: nextTeacherId,
            ...(nextTeacherName ? { teacherName: nextTeacherName } : {}),
          })
          .where(matWhere)
          .run();

        await tx
          .update(lmsAssignments)
          .set({
            teacherId: nextTeacherId,
            ...(nextTeacherName ? { teacherName: nextTeacherName } : {}),
          })
          .where(asgWhere)
          .run();
      }

      return updatedRow;
    });

    return NextResponse.json(updated);
  } catch (error: unknown) {
    if (error instanceof Error && error.message === "NOT_FOUND") {
      return NextResponse.json(
        { error: "Mata pelajaran tidak ditemukan" },
        { status: 404 }
      );
    }
    if (error instanceof Error && error.message === "DUPLICATE_SUBJECT") {
      return NextResponse.json(
        { error: `Mata pelajaran '${namaMapel}' sudah terdaftar` },
        { status: 400 }
      );
    }
    const message =
      error instanceof Error ? error.message : "Gagal mengupdate pelajaran";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

// DELETE /api/subjects/[id] — delete subject
export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canEditSubjects) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;

  try {
    await Promise.all([ensureLmsTables(), ensureEvaluationTables()]);
    const [targetSubject] = await db
      .select()
      .from(subjects)
      .where(eq(subjects.id, id))
      .all();

    if (!targetSubject) {
      return NextResponse.json(
        { error: "Mata pelajaran tidak ditemukan" },
        { status: 404 }
      );
    }

    // Check references in attendance table
    const attendanceRefs = await db
      .select()
      .from(attendance)
      .where(eq(attendance.mapel, targetSubject.namaMapel))
      .limit(1)
      .all();

    // Check references in spkScores table
    const scoreRefs = await db
      .select()
      .from(spkScores)
      .where(eq(spkScores.mapel, targetSubject.namaMapel))
      .limit(1)
      .all();

    if (attendanceRefs.length > 0 || scoreRefs.length > 0) {
      return NextResponse.json(
        {
          error:
            "Tidak dapat menghapus mata pelajaran karena memiliki data absensi atau nilai aktif.",
        },
        { status: 400 }
      );
    }

    const [lmsMatRefs, lmsAsgRefs] = await Promise.all([
      db
        .select({ id: lmsMaterials.id })
        .from(lmsMaterials)
        .where(eq(lmsMaterials.mapel, targetSubject.namaMapel))
        .limit(1)
        .all(),
      db
        .select({ id: lmsAssignments.id })
        .from(lmsAssignments)
        .where(eq(lmsAssignments.mapel, targetSubject.namaMapel))
        .limit(1)
        .all(),
    ]);

    if (lmsMatRefs.length > 0 || lmsAsgRefs.length > 0) {
      return NextResponse.json(
        {
          error:
            "Tidak dapat menghapus mata pelajaran karena masih memiliki materi atau tugas LMS aktif.",
        },
        { status: 400 }
      );
    }

    const [evalReceiptRefs, evalResponseRefs] = await Promise.all([
      db
        .select({ id: teacherEvaluationReceipts.id })
        .from(teacherEvaluationReceipts)
        .where(eq(teacherEvaluationReceipts.mapel, targetSubject.namaMapel))
        .limit(1)
        .all(),
      db
        .select({ id: teacherEvaluationResponses.id })
        .from(teacherEvaluationResponses)
        .where(eq(teacherEvaluationResponses.mapel, targetSubject.namaMapel))
        .limit(1)
        .all(),
    ]);

    if (evalReceiptRefs.length > 0 || evalResponseRefs.length > 0) {
      return NextResponse.json(
        {
          error:
            "Tidak dapat menghapus mata pelajaran karena masih memiliki riwayat evaluasi guru.",
        },
        { status: 400 }
      );
    }

    const deleted = await db.transaction(async (tx) => {
      await tx
        .delete(spkGradingCategories)
        .where(eq(spkGradingCategories.mapel, targetSubject.namaMapel));
      await tx
        .delete(curriculumTargets)
        .where(eq(curriculumTargets.mapel, targetSubject.namaMapel));
      const [row] = await tx
        .delete(subjects)
        .where(eq(subjects.id, id))
        .returning();
      return row;
    });

    if (!deleted) {
      return NextResponse.json(
        { error: "Mata pelajaran tidak ditemukan" },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Gagal menghapus pelajaran";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
