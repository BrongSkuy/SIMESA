import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { db } from "@/db";
import { classes } from "@/db/schema";
import {
  getClassReportSummary,
  getMultiClassReportSummary,
} from "@/lib/erapor";
import { resolveEraporAccessForUser } from "@/lib/erapor-auth";
import { canAccessEraporClass } from "@/lib/erapor-utils";

export const dynamic = "force-dynamic";

// GET /api/erapor/class/[kelas]?periode=...
// Mendukung kelas="ALL" untuk menampilkan rekap gabungan seluruh kelas sesuai cakupan RBAC.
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
  const { searchParams } = new URL(request.url);
  const periode = searchParams.get("periode") || undefined;

  if (decodedKelas.toUpperCase() === "ALL") {
    if (!eraporAccess.canAccessManagement) {
      return NextResponse.json(
        {
          error:
            "Akses ditolak: Halaman E-Rapor hanya tersedia untuk Wali Kelas, Kepala Sekolah, dan Administrator",
        },
        { status: 403 }
      );
    }

    try {
      const targetClasses =
        eraporAccess.scope === "homeroom"
          ? eraporAccess.allowedClasses
          : (await db.select({ namaKelas: classes.namaKelas }).from(classes).all()).map(
              (c) => c.namaKelas
            );

      const summary = await getMultiClassReportSummary(targetClasses, periode);
      return NextResponse.json(summary);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : "Gagal memuat rekap rapor semua kelas";
      return NextResponse.json({ error: msg }, { status: 500 });
    }
  }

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

  try {
    const summary = await getClassReportSummary(decodedKelas, periode);
    return NextResponse.json(summary);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Gagal memuat rekap rapor kelas";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

