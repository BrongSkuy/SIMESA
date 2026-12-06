import { NextResponse } from "next/server";
import { db } from "@/db";
import { students } from "@/db/schema";
import { eq, or } from "drizzle-orm";
import { getRequestAuth } from "@/lib/rbac-server";
import { getParentMonitoringReport } from "@/lib/parent-monitoring-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

// GET /api/parent-monitoring/me — agregasi data Pantauan Orang Tua milik akun SISWA yang sedang login
export async function GET() {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (authCtx.primaryRole !== "SISWA") {
    return NextResponse.json(
      { error: "Halaman ini khusus untuk akun Siswa dan Orang Tua." },
      { status: 403 }
    );
  }

  try {
    const username = (authCtx.session.user as Record<string, unknown>)
      ?.username as string | undefined;
    const conditions = [eq(students.userId, authCtx.userId)];
    if (username) {
      conditions.push(eq(students.nis, username));
    }

    const [student] = await db
      .select({ id: students.id })
      .from(students)
      .where(conditions.length > 1 ? or(...conditions) : conditions[0])
      .limit(1);

    if (!student) {
      return NextResponse.json(
        { error: "Profil siswa tidak ditemukan untuk akun ini." },
        { status: 404 }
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
    console.error("[GET /api/parent-monitoring/me] Error:", error);
    return NextResponse.json(
      { error: "Gagal memuat laporan pantauan orang tua. Silakan coba lagi." },
      { status: 500 }
    );
  }
}
