import { NextRequest, NextResponse } from "next/server";
import { getRequestAuth, getRequestIp } from "@/lib/rbac-server";
import {
  evaluationExportLogSchema,
  parseJsonBody,
} from "@/lib/api-validation";
import { logActivity } from "@/lib/audit-server";

// POST /api/evaluations/export-log — mencatat aktivitas ekspor laporan PDF atau Excel
export async function POST(request: NextRequest) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const canAccess =
    authCtx.access.canViewEvaluationManagement ||
    authCtx.access.canViewOwnEvaluations;

  if (!canAccess) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const parsed = await parseJsonBody(request, evaluationExportLogSchema);
  if (!parsed.success) return parsed.response;
  const { format, periodId, periodName, scope } = parsed.data;

  // Tegakkan cakupan & format secara otoritatif di sisi server agar guru tidak dapat memalsukan log ekspor sekolah
  const effectiveScope = authCtx.access.canViewEvaluationManagement
    ? scope
    : "self";
  if (format === "EXCEL" && !authCtx.access.canViewEvaluationManagement) {
    return NextResponse.json(
      { error: "Akses ditolak: ekspor Excel hanya tersedia untuk Admin dan Kepala Sekolah." },
      { status: 403 }
    );
  }

  try {
    const scopeText =
      effectiveScope === "self"
        ? "evaluasi diri guru"
        : "rekapitulasi evaluasi guru sekolah";
    await logActivity({
      userId: authCtx.userId,
      userName: authCtx.session.user.name || "Pengguna",
      userRole: authCtx.primaryRole.toLowerCase(),
      action: "EXPORT",
      module: "EVALUASI_GURU",
      targetId: periodId || "evaluasi-guru",
      targetName: periodName || "Laporan Evaluasi Guru",
      description: `Mengekspor laporan ${scopeText} dalam format ${format}`,
      details: { format, scope: effectiveScope, periodId: periodId || null },
      ipAddress: getRequestIp(authCtx.reqHeaders),
    });

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Gagal mencatat riwayat ekspor";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
