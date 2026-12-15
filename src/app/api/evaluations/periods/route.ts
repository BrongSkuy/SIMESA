import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { teacherEvaluationPeriods } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getRequestAuth, getRequestIp } from "@/lib/rbac-server";
import {
  evaluationPeriodCreateSchema,
  parseJsonBody,
} from "@/lib/api-validation";
import { logActivity } from "@/lib/audit-server";
import { ensureDefaultEvaluationQuestions } from "@/lib/evaluations-db";
import { listEvaluationPeriodsServer } from "@/lib/evaluations-server";

// GET /api/evaluations/periods
export async function GET() {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const canAccess =
    authCtx.access.canViewEvaluationManagement ||
    authCtx.access.canViewOwnEvaluations ||
    authCtx.access.canSubmitEvaluations;

  if (!canAccess) {
    return NextResponse.json(
      { error: "Akses ditolak ke modul Evaluasi Guru." },
      { status: 403 }
    );
  }

  try {
    const periods = await listEvaluationPeriodsServer();

    // Untuk siswa, hanya tampilkan periode aktif (ringkas tanpa angka agregasi sekolah)
    if (
      authCtx.access.canSubmitEvaluations &&
      !authCtx.access.canViewEvaluationManagement &&
      !authCtx.access.canViewOwnEvaluations
    ) {
      const activeOnly = periods
        .filter((p) => p.isActive)
        .map((p) => ({
          id: p.id,
          namaPeriode: p.namaPeriode,
          periodeAkademik: p.periodeAkademik,
          tanggalMulai: p.tanggalMulai,
          tanggalSelesai: p.tanggalSelesai,
          deskripsi: p.deskripsi,
          isActive: p.isActive,
          statusJadwal: p.statusJadwal,
          windowStatus: p.windowStatus,
        }));
      return NextResponse.json({ periods: activeOnly });
    }

    return NextResponse.json({ periods });
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Gagal memuat daftar periode evaluasi";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

// POST /api/evaluations/periods — khusus Admin dan Superadmin
export async function POST(request: NextRequest) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canManageEvaluations) {
    return NextResponse.json(
      {
        error:
          "Akses ditolak: hanya Administrator yang dapat membuat periode evaluasi guru.",
      },
      { status: 403 }
    );
  }

  const parsed = await parseJsonBody(request, evaluationPeriodCreateSchema);
  if (!parsed.success) return parsed.response;
  const body = parsed.data;

  try {
    await ensureDefaultEvaluationQuestions();
    const nowIso = new Date().toISOString();

    const created = await db.transaction(async (tx) => {
      // Tegakkan maksimal 1 periode aktif dalam satu waktu
      if (body.isActive) {
        await tx
          .update(teacherEvaluationPeriods)
          .set({ isActive: false, updatedAt: nowIso })
          .where(eq(teacherEvaluationPeriods.isActive, true))
          .run();
      }

      const [row] = await tx
        .insert(teacherEvaluationPeriods)
        .values({
          namaPeriode: body.namaPeriode,
          periodeAkademik: body.periodeAkademik,
          tanggalMulai: body.tanggalMulai,
          tanggalSelesai: body.tanggalSelesai,
          deskripsi: body.deskripsi ?? null,
          isActive: Boolean(body.isActive),
          createdBy: authCtx.session.user.name || authCtx.userId,
          createdAt: nowIso,
          updatedAt: nowIso,
        })
        .returning();

      return row;
    });

    await logActivity({
      userId: authCtx.userId,
      userName: authCtx.session.user.name || "Administrator",
      userRole: authCtx.primaryRole.toLowerCase(),
      action: "CREATE",
      module: "EVALUASI_GURU",
      targetId: created.id,
      targetName: created.namaPeriode,
      description: `Membuat periode evaluasi guru ${created.namaPeriode} (${created.periodeAkademik}) dengan status ${created.isActive ? "Aktif" : "Nonaktif"}`,
      details: {
        periodeAkademik: created.periodeAkademik,
        tanggalMulai: created.tanggalMulai,
        tanggalSelesai: created.tanggalSelesai,
        isActive: created.isActive,
      },
      ipAddress: getRequestIp(authCtx.reqHeaders),
    });

    return NextResponse.json(created, { status: 201 });
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Gagal membuat periode evaluasi guru";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
