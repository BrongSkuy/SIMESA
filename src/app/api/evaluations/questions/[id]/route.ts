import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import {
  teacherEvaluationQuestions,
  teacherEvaluationResponses,
} from "@/db/schema";
import { and, eq, ne } from "drizzle-orm";
import { getRequestAuth, getRequestIp } from "@/lib/rbac-server";
import {
  evaluationQuestionUpdateSchema,
  parseJsonBody,
} from "@/lib/api-validation";
import { logActivity } from "@/lib/audit-server";
import { ensureEvaluationTables } from "@/lib/evaluations-db";

// PUT /api/evaluations/questions/[id]
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canManageEvaluations) {
    return NextResponse.json(
      {
        error:
          "Akses ditolak: hanya Administrator yang dapat mengubah pertanyaan evaluasi.",
      },
      { status: 403 }
    );
  }

  const { id } = await params;
  const parsed = await parseJsonBody(request, evaluationQuestionUpdateSchema);
  if (!parsed.success) return parsed.response;
  const body = parsed.data;

  try {
    await ensureEvaluationTables();
    const nowIso = new Date().toISOString();

    const updated = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(teacherEvaluationQuestions)
        .where(eq(teacherEvaluationQuestions.id, id))
        .limit(1);

      if (!existing) {
        throw new Error("NOT_FOUND");
      }

      // Cegah menonaktifkan pertanyaan aktif terakhir secara atomik
      if (body.isActive === false && existing.isActive) {
        const otherActive = await tx
          .select({ id: teacherEvaluationQuestions.id })
          .from(teacherEvaluationQuestions)
          .where(
            and(
              eq(teacherEvaluationQuestions.isActive, true),
              ne(teacherEvaluationQuestions.id, id)
            )
          )
          .limit(1)
          .all();

        if (otherActive.length === 0) {
          throw new Error("LAST_ACTIVE_QUESTION");
        }
      }

      const [row] = await tx
        .update(teacherEvaluationQuestions)
        .set({
          urutan: body.urutan ?? existing.urutan,
          aspek: body.aspek ?? existing.aspek,
          pertanyaan: body.pertanyaan ?? existing.pertanyaan,
          isActive:
            body.isActive !== undefined ? body.isActive : existing.isActive,
          updatedAt: nowIso,
        })
        .where(eq(teacherEvaluationQuestions.id, id))
        .returning();

      return row;
    });

    await logActivity({
      userId: authCtx.userId,
      userName: authCtx.session.user.name || "Administrator",
      userRole: authCtx.primaryRole.toLowerCase(),
      action: "UPDATE",
      module: "EVALUASI_GURU",
      targetId: updated.id,
      targetName: `Pertanyaan #${updated.urutan} (${updated.aspek})`,
      description: `Memperbarui pertanyaan evaluasi nomor ${updated.urutan} pada aspek ${updated.aspek}`,
      details: {
        urutan: updated.urutan,
        aspek: updated.aspek,
        isActive: updated.isActive,
      },
      ipAddress: getRequestIp(authCtx.reqHeaders),
    });

    return NextResponse.json(updated);
  } catch (error: unknown) {
    if (error instanceof Error && error.message === "NOT_FOUND") {
      return NextResponse.json(
        { error: "Pertanyaan evaluasi tidak ditemukan." },
        { status: 404 }
      );
    }
    if (error instanceof Error && error.message === "LAST_ACTIVE_QUESTION") {
      return NextResponse.json(
        {
          error:
            "Minimal harus ada 1 pertanyaan aktif pada bank kuesioner evaluasi.",
        },
        { status: 400 }
      );
    }
    const message =
      error instanceof Error
        ? error.message
        : "Gagal memperbarui pertanyaan evaluasi";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

// DELETE /api/evaluations/questions/[id]
export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canManageEvaluations) {
    return NextResponse.json(
      {
        error:
          "Akses ditolak: hanya Administrator yang dapat menghapus pertanyaan evaluasi.",
      },
      { status: 403 }
    );
  }

  const { id } = await params;

  try {
    await ensureEvaluationTables();

    const existing = await db.transaction(async (tx) => {
      const [row] = await tx
        .select()
        .from(teacherEvaluationQuestions)
        .where(eq(teacherEvaluationQuestions.id, id))
        .limit(1);

      if (!row) {
        throw new Error("NOT_FOUND");
      }

      // Cegah menghapus pertanyaan aktif terakhir secara atomik
      if (row.isActive) {
        const otherActive = await tx
          .select({ id: teacherEvaluationQuestions.id })
          .from(teacherEvaluationQuestions)
          .where(
            and(
              eq(teacherEvaluationQuestions.isActive, true),
              ne(teacherEvaluationQuestions.id, id)
            )
          )
          .limit(1)
          .all();

        if (otherActive.length === 0) {
          throw new Error("LAST_ACTIVE_QUESTION");
        }
      }

      // Cek apakah pertanyaan sudah dipakai dalam respons historis secara atomik
      const allResponses = await tx
        .select({ answersJson: teacherEvaluationResponses.answersJson })
        .from(teacherEvaluationResponses)
        .all();

      const isUsed = allResponses.some((r) => {
        try {
          const parsed = JSON.parse(r.answersJson);
          return (
            Array.isArray(parsed) &&
            parsed.some(
              (item) =>
                item && typeof item === "object" && item.questionId === id
            )
          );
        } catch {
          return false;
        }
      });

      if (isUsed) {
        throw new Error("QUESTION_IN_USE");
      }

      await tx
        .delete(teacherEvaluationQuestions)
        .where(eq(teacherEvaluationQuestions.id, id))
        .run();

      return row;
    });

    await logActivity({
      userId: authCtx.userId,
      userName: authCtx.session.user.name || "Administrator",
      userRole: authCtx.primaryRole.toLowerCase(),
      action: "DELETE",
      module: "EVALUASI_GURU",
      targetId: existing.id,
      targetName: `Pertanyaan #${existing.urutan} (${existing.aspek})`,
      description: `Menghapus pertanyaan evaluasi nomor ${existing.urutan} pada aspek ${existing.aspek}`,
      details: {
        urutan: existing.urutan,
        aspek: existing.aspek,
      },
      ipAddress: getRequestIp(authCtx.reqHeaders),
    });

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    if (error instanceof Error && error.message === "NOT_FOUND") {
      return NextResponse.json(
        { error: "Pertanyaan evaluasi tidak ditemukan." },
        { status: 404 }
      );
    }
    if (error instanceof Error && error.message === "LAST_ACTIVE_QUESTION") {
      return NextResponse.json(
        {
          error:
            "Tidak dapat menghapus satu-satunya pertanyaan aktif pada bank kuesioner.",
        },
        { status: 400 }
      );
    }
    if (error instanceof Error && error.message === "QUESTION_IN_USE") {
      return NextResponse.json(
        {
          error:
            "Pertanyaan ini sudah memiliki riwayat jawaban evaluasi sehingga tidak dapat dihapus. Gunakan tombol Nonaktifkan agar arsip laporan periode sebelumnya tetap utuh.",
        },
        { status: 409 }
      );
    }
    const message =
      error instanceof Error
        ? error.message
        : "Gagal menghapus pertanyaan evaluasi";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
