import { NextResponse } from "next/server";
import { db } from "@/db";
import {
  students,
  spkPublishStatus,
  spkResults,
  academicYears,
} from "@/db/schema";
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { DEFAULT_PERIODE } from "@/lib/utils";

export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const appRole = (session.user as Record<string, unknown>)?.appRole;
  if (appRole !== "SISWA") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  // Find student profile to get class
  const [student] = await db
    .select()
    .from(students)
    .where(eq(students.userId, session.user.id));

  if (!student) {
    return NextResponse.json({ error: "Profil siswa tidak ditemukan" }, { status: 404 });
  }

  // Get active period
  const [activeYear] = await db.select().from(academicYears).where(eq(academicYears.isActive, true));
  const activePeriode = activeYear ? `${activeYear.tahunAjaran}-${activeYear.semester}` : DEFAULT_PERIODE;

  // Verify publish status
  const [publishStatus] = await db
    .select()
    .from(spkPublishStatus)
    .where(eq(spkPublishStatus.periode, activePeriode));

  if (!publishStatus || !publishStatus.isPublished) {
    return NextResponse.json({
      isPublished: false,
      activePeriode,
      data: [],
    });
  }

  // Read locked snapshot from spkResults (consistent with /api/spk/calculate)
  const publishedRows = await db
    .select({
      studentId: spkResults.studentId,
      namaLengkap: students.namaLengkap,
      kelas: spkResults.kelas,
      rawScore: spkResults.rawScore,
      persentase: spkResults.persentase,
    })
    .from(spkResults)
    .innerJoin(students, eq(spkResults.studentId, students.id))
    .where(eq(spkResults.periode, activePeriode))
    .all();

  const leaderboard = publishedRows
    .filter((r) => r.kelas.toLowerCase() === student.kelas.toLowerCase())
    .sort(
      (a, b) =>
        b.rawScore - a.rawScore || a.namaLengkap.localeCompare(b.namaLengkap)
    )
    .map((r, idx) => ({
      rank: idx + 1,
      studentId: r.studentId,
      namaLengkap: r.namaLengkap,
      kelas: r.kelas,
      skorSPK: r.persentase,
    }));

  return NextResponse.json({
    isPublished: true,
    activePeriode,
    data: leaderboard,
  });
}
