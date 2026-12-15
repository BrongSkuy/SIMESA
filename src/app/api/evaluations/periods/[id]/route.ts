import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import {
  teacherEvaluationPeriods,
  teacherEvaluationReceipts,
  teacherEvaluationResponses,
} from "@/db/schema";
import { eq, ne } from "drizzle-orm";
import { getRequestAuth, getRequestIp } from "@/lib/rbac-server";
import {
  evaluationPeriodUpdateSchema,
  parseJsonBody,
} from "@/lib/api-validation";
import { logActivity } from "@/lib/audit-server";
import { ensureEvaluationTables } from "@/lib/evaluations-db";

// PUT /api/evaluations/periods/[id]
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
          "Akses ditolak: hanya Administrator yang dapat mengubah periode evaluasi guru.",
      },
      { status: 403 }
    );
  }

  const { id } = await params;
  const parsed = await parseJsonBody(request, evaluationPeriodUpdateSchema);
  if (!parsed.success) return parsed.response;
  const body = parsed.data;

  try {
    await ensureEvaluationTables();

    const [existing] = await db
      .select()
      .from(teacherEvaluationPeriods)
      .where(eq(teacherEvaluationPeriods.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: "Periode evaluasi tidak ditemukan." },
        { status: 404 }
      );
    }

    const nextTanggalMulai = body.tanggalMulai ?? existing.tanggalMulai;
    const nextTanggalSelesai = body.tanggalSelesai ?? existing.tanggalSelesai;
    if (nextTanggalSelesai < nextTanggalMulai) {
      return NextResponse.json(
        {
          error:
            "Tanggal selesai harus sama dengan atau setelah tanggal mulai.",
        },
        { status: 400 }
      );
    }

    const nowIso = new Date().toISOString();
    const nextIsActive =
      body.isActive !== undefined ? body.isActive : existing.isActive;

    const updated = await db.transaction(async (tx) => {
      if (nextIsActive) {
        await tx
          .update(teacherEvaluationPeriods)
          .set({ isActive: false, updatedAt: nowIso })
          .where(ne(teacherEvaluationPeriods.id, id))
          .run();
      }

      const [row] = await tx
        .update(teacherEvaluationPeriods)
        .set({
          namaPeriode: body.namaPeriode ?? existing.namaPeriode,
          periodeAkademik: body.periodeAkademik ?? existing.periodeAkademik,
          tanggalMulai: nextTanggalMulai,
          tanggalSelesai: nextTanggalSelesai,
          deskripsi:
            body.deskripsi !== undefined ? body.deskripsi : existing.deskripsi,
          isActive: nextIsActive,
          updatedAt: nowIso,
        })
        .where(eq(teacherEvaluationPeriods.id, id))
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
      targetName: updated.namaPeriode,
      description: `Memperbarui periode evaluasi guru ${updated.namaPeriode} (${updated.isActive ? "Aktif" : "Nonaktif"})`,
      details: {
        periodeAkademik: updated.periodeAkademik,
        tanggalMulai: updated.tanggalMulai,
        tanggalSelesai: updated.tanggalSelesai,
        isActive: updated.isActive,
      },
      ipAddress: getRequestIp(authCtx.reqHeaders),
    });

    return NextResponse.json(updated);
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Gagal memperbarui periode evaluasi guru";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

// DELETE /api/evaluations/periods/[id]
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
          "Akses ditolak: hanya Administrator yang dapat menghapus periode evaluasi guru.",
      },
      { status: 403 }
    );
  }

  const { id } = await params;

  try {
    await ensureEvaluationTables();

    const [existing] = await db
      .select()
      .from(teacherEvaluationPeriods)
      .where(eq(teacherEvaluationPeriods.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: "Periode evaluasi tidak ditemukan." },
        { status: 404 }
      );
    }

    if (existing.isActive) {
      return NextResponse.json(
        {
          error:
            "Periode evaluasi yang sedang aktif tidak dapat dihapus. Nonaktifkan periode terlebih dahulu.",
        },
        { status: 409 }
      );
    }

    await db.transaction(async (tx) => {
      await tx
        .delete(teacherEvaluationReceipts)
        .where(eq(teacherEvaluationReceipts.evaluationPeriodId, id))
        .run();
      await tx
        .delete(teacherEvaluationResponses)
        .where(eq(teacherEvaluationResponses.evaluationPeriodId, id))
        .run();
      await tx
        .delete(teacherEvaluationPeriods)
        .where(eq(teacherEvaluationPeriods.id, id))
        .run();
    });

    await logActivity({
      userId: authCtx.userId,
      userName: authCtx.session.user.name || "Administrator",
      userRole: authCtx.primaryRole.toLowerCase(),
      action: "DELETE",
      module: "EVALUASI_GURU",
      targetId: existing.id,
      targetName: existing.namaPeriode,
      description: `Menghapus periode evaluasi guru ${existing.namaPeriode} beserta seluruh arsip respons terkait`,
      details: {
        periodeAkademik: existing.periodeAkademik,
        tanggalMulai: existing.tanggalMulai,
        tanggalSelesai: existing.tanggalSelesai,
      },
      ipAddress: getRequestIp(authCtx.reqHeaders),
    });

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Gagal menghapus periode evaluasi guru";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
