import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { teacherEvaluationQuestions } from "@/db/schema";
import { sql } from "drizzle-orm";
import { getRequestAuth, getRequestIp } from "@/lib/rbac-server";
import {
  evaluationQuestionCreateSchema,
  parseJsonBody,
} from "@/lib/api-validation";
import { logActivity } from "@/lib/audit-server";
import { ensureDefaultEvaluationQuestions } from "@/lib/evaluations-db";
import { listEvaluationQuestionsServer } from "@/lib/evaluations-server";

// GET /api/evaluations/questions
export async function GET(request: NextRequest) {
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
      { error: "Akses ditolak ke bank pertanyaan Evaluasi Guru." },
      { status: 403 }
    );
  }

  try {
    const wantInactive =
      request.nextUrl.searchParams.get("includeInactive") === "true" &&
      authCtx.access.canViewEvaluationManagement;

    const questions = await listEvaluationQuestionsServer({
      includeInactive: wantInactive,
    });
    return NextResponse.json({ questions });
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Gagal memuat bank pertanyaan evaluasi";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

// POST /api/evaluations/questions — khusus Admin dan Superadmin
export async function POST(request: NextRequest) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canManageEvaluations) {
    return NextResponse.json(
      {
        error:
          "Akses ditolak: hanya Administrator yang dapat menambah pertanyaan evaluasi.",
      },
      { status: 403 }
    );
  }

  const parsed = await parseJsonBody(request, evaluationQuestionCreateSchema);
  if (!parsed.success) return parsed.response;
  const body = parsed.data;

  try {
    await ensureDefaultEvaluationQuestions();
    const nowIso = new Date().toISOString();

    let nextUrutan = body.urutan;
    if (nextUrutan === undefined) {
      const [maxRow] = await db
        .select({
          maxUrutan: sql<number>`coalesce(max(${teacherEvaluationQuestions.urutan}), 0)`,
        })
        .from(teacherEvaluationQuestions)
        .all();
      nextUrutan = Number(maxRow?.maxUrutan || 0) + 1;
    }

    const [created] = await db
      .insert(teacherEvaluationQuestions)
      .values({
        urutan: nextUrutan,
        aspek: body.aspek,
        pertanyaan: body.pertanyaan,
        isActive: body.isActive ?? true,
        createdAt: nowIso,
        updatedAt: nowIso,
      })
      .returning();

    await logActivity({
      userId: authCtx.userId,
      userName: authCtx.session.user.name || "Administrator",
      userRole: authCtx.primaryRole.toLowerCase(),
      action: "CREATE",
      module: "EVALUASI_GURU",
      targetId: created.id,
      targetName: `Pertanyaan #${created.urutan} (${created.aspek})`,
      description: `Menambahkan pertanyaan evaluasi baru pada aspek ${created.aspek}`,
      details: {
        urutan: created.urutan,
        aspek: created.aspek,
        isActive: created.isActive,
      },
      ipAddress: getRequestIp(authCtx.reqHeaders),
    });

    return NextResponse.json(created, { status: 201 });
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Gagal menambahkan pertanyaan evaluasi";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
