import { NextResponse } from "next/server";
import { getRequestAuth } from "@/lib/rbac-server";
import { getCounselingOverviewSummary } from "@/lib/counseling-server";

// GET /api/counseling/overview — Ringkasan statistik layanan konseling
export async function GET() {
  try {
    const authCtx = await getRequestAuth();
    if (!authCtx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (!authCtx.access.canViewCounseling) {
      return NextResponse.json(
        { error: "Akses ditolak. Ringkasan konseling hanya untuk Guru BK dan manajemen." },
        { status: 403 }
      );
    }

    const summary = await getCounselingOverviewSummary(
      authCtx.access.canViewConfidentialCounseling
    );
    return NextResponse.json(summary);
  } catch (error) {
    console.error("Error fetching counseling overview:", error);
    return NextResponse.json(
      { error: "Gagal mengambil ringkasan statistik konseling" },
      { status: 500 }
    );
  }
}
