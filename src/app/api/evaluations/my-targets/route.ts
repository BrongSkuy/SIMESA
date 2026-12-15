import { NextResponse } from "next/server";
import { getRequestAuth } from "@/lib/rbac-server";
import { getStudentEvaluationTargets } from "@/lib/evaluations-server";

// GET /api/evaluations/my-targets — khusus SISWA
export async function GET() {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canSubmitEvaluations) {
    return NextResponse.json(
      {
        error:
          "Akses ditolak: daftar target evaluasi hanya tersedia untuk akun siswa.",
      },
      { status: 403 }
    );
  }

  try {
    const data = await getStudentEvaluationTargets(authCtx.userId);
    return NextResponse.json(data);
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Gagal memuat daftar guru yang akan dievaluasi";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
