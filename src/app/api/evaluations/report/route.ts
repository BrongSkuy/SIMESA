import { NextRequest, NextResponse } from "next/server";
import { getRequestAuth } from "@/lib/rbac-server";
import {
  EvaluationBusinessError,
  getEvaluationReportServer,
} from "@/lib/evaluations-server";

// GET /api/evaluations/report — Admin, Kepala Sekolah (school scope), dan Guru (self scope)
export async function GET(request: NextRequest) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const canAccess =
    authCtx.access.canViewEvaluationManagement ||
    authCtx.access.canViewOwnEvaluations;

  if (!canAccess) {
    return NextResponse.json(
      {
        error:
          "Akses ditolak: Anda tidak berwenang melihat laporan evaluasi guru.",
      },
      { status: 403 }
    );
  }

  try {
    const sp = request.nextUrl.searchParams;
    const report = await getEvaluationReportServer(authCtx, {
      periodId: sp.get("periodId"),
      teacherId: sp.get("teacherId"),
      search: sp.get("search"),
    });
    return NextResponse.json(report);
  } catch (error: unknown) {
    if (error instanceof EvaluationBusinessError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status }
      );
    }
    const message =
      error instanceof Error
        ? error.message
        : "Gagal memuat laporan evaluasi guru";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
