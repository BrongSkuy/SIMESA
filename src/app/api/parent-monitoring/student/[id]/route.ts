import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { students } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getRequestAuth } from "@/lib/rbac-server";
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
      { error: "Gunakan endpoint /api/parent-monitoring/me untuk akun siswa." },
      { status: 403 }
    );
  }

  const { id } = await params;

  try {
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
