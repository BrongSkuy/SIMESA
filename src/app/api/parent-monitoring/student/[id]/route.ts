import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { students } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getHomeroomClassesForUser, getRequestAuth } from "@/lib/rbac-server";
import {
  canStaffPreviewStudentMonitoring,
  getParentMonitoringReport,
} from "@/lib/parent-monitoring-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

// GET /api/parent-monitoring/student/[id] — pratinjau Pantauan Orang Tua oleh Admin, Kepsek, atau Wali Kelas binaan
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (authCtx.primaryRole === "SISWA") {
    return NextResponse.json(
      {
        error:
          "Gunakan halaman Pantauan Orang Tua pada portal siswa untuk melihat data pribadi Anda.",
      },
      { status: 403 }
    );
  }

  const { id } = await params;

  try {
    // Cek kelayakan peran lebih dulu sebelum query siswa agar mencegah enumerasi ID
    const hasGlobalPreview =
      authCtx.access.isSuperAdmin ||
      authCtx.access.isAdmin ||
      authCtx.access.isExecutiveReadOnly;
    if (!hasGlobalPreview) {
      const homeroomClasses = await getHomeroomClassesForUser(authCtx.userId);
      if (homeroomClasses.length === 0) {
        return NextResponse.json(
          {
            error:
              "Akses ditolak. Hanya Admin, Kepala Sekolah, atau Wali Kelas binaan yang dapat melihat pratinjau ini.",
          },
          { status: 403 }
        );
      }
    }

    const [student] = await db
      .select({ id: students.id, kelas: students.kelas })
      .from(students)
      .where(eq(students.id, id))
      .limit(1);

    if (!student) {
      return NextResponse.json(
        { error: "Data siswa tidak ditemukan." },
        { status: 404 }
      );
    }

    const allowed = await canStaffPreviewStudentMonitoring(
      authCtx,
      student.kelas
    );
    if (!allowed) {
      return NextResponse.json(
        {
          error:
            "Akses ditolak. Hanya Admin, Kepala Sekolah, atau Wali Kelas binaan yang dapat melihat pratinjau ini.",
        },
        { status: 403 }
      );
    }

    const report = await getParentMonitoringReport(student.id);
    if (!report) {
      return NextResponse.json(
        { error: "Data pantauan siswa tidak ditemukan." },
        { status: 404 }
      );
    }

    return NextResponse.json(report);
  } catch (error: unknown) {
    console.error("[GET /api/parent-monitoring/student/[id]] Error:", error);
    return NextResponse.json(
      { error: "Gagal mengambil pratinjau pantauan orang tua. Silakan coba lagi." },
      { status: 500 }
    );
  }
}
