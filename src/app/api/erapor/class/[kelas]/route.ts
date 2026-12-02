import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { getClassReportSummary } from "@/lib/erapor";
import { resolveEraporAccessForUser } from "@/lib/erapor-auth";
import { canAccessEraporClass } from "@/lib/erapor-utils";

export const dynamic = "force-dynamic";

// GET /api/erapor/class/[kelas]?periode=...
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ kelas: string }> }
) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { kelas } = await params;
  const decodedKelas = decodeURIComponent(kelas).trim();

  if (!decodedKelas) {
    return NextResponse.json(
      { error: "Parameter kelas wajib diisi" },
      { status: 400 }
    );
  }

  const eraporAccess = await resolveEraporAccessForUser(session.user.id);
  if (!canAccessEraporClass(eraporAccess, decodedKelas)) {
    return NextResponse.json(
      {
        error: eraporAccess.canAccessManagement
          ? `Akses ditolak: Anda hanya berwenang mengakses E-Rapor kelas binaan Anda`
          : "Akses ditolak: Halaman E-Rapor hanya tersedia untuk Wali Kelas, Kepala Sekolah, dan Administrator",
      },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(request.url);
  const periode = searchParams.get("periode") || undefined;

  try {
    const summary = await getClassReportSummary(decodedKelas, periode);
    return NextResponse.json(summary);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Gagal memuat rekap rapor kelas";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

