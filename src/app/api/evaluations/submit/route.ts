import { NextRequest, NextResponse } from "next/server";
import { getRequestAuth } from "@/lib/rbac-server";
import {
  evaluationSubmitSchema,
  parseJsonBody,
} from "@/lib/api-validation";
import {
  EvaluationBusinessError,
  submitAnonymousEvaluation,
} from "@/lib/evaluations-server";

// POST /api/evaluations/submit — khusus SISWA aktif (Zero-Link Two-Table Anonymity)
export async function POST(request: NextRequest) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canSubmitEvaluations) {
    return NextResponse.json(
      {
        error:
          "Akses ditolak: hanya akun siswa yang dapat mengirimkan evaluasi guru.",
      },
      { status: 403 }
    );
  }

  const parsed = await parseJsonBody(request, evaluationSubmitSchema);
  if (!parsed.success) return parsed.response;

  try {
    const receipt = await submitAnonymousEvaluation(authCtx, parsed.data);
    return NextResponse.json(
      {
        success: true,
        message:
          "Terima kasih. Evaluasi pengajaran Anda berhasil dikirimkan secara anonim.",
        receipt,
      },
      { status: 201 }
    );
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
        : "Gagal menyimpan evaluasi pengajaran";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
