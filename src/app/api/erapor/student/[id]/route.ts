import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { students } from "@/db/schema";
import { eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { getStudentReportCard } from "@/lib/erapor";
import { resolveEraporAccessForUser } from "@/lib/erapor-auth";
import { canAccessEraporClass, canStudentPrintErapor } from "@/lib/erapor-utils";

export const dynamic = "force-dynamic";

// GET /api/erapor/student/[id]?periode=...
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const studentId = id?.trim();

  if (!studentId) {
    return NextResponse.json(
      { error: "Parameter ID siswa wajib diisi" },
      { status: 400 }
    );
  }

  const eraporAccess = await resolveEraporAccessForUser(session.user.id);
  const isSelfStudent = eraporAccess.scope === "self";

  // Jika siswa mengakses, pastikan siswa hanya mengakses rapor dirinya sendiri
  if (isSelfStudent) {
    const [ownStudent] = await db
      .select({ id: students.id })
      .from(students)
      .where(eq(students.userId, session.user.id));

    if (!ownStudent || ownStudent.id !== studentId) {
      return NextResponse.json(
        { error: "Akses ditolak: Anda hanya dapat melihat rapor Anda sendiri" },
        { status: 403 }
      );
    }
  } else if (!eraporAccess.canAccessManagement) {
    return NextResponse.json(
      {
        error:
          "Akses ditolak: Hanya Wali Kelas, Kepala Sekolah, dan Administrator yang dapat mengakses E-Rapor siswa",
      },
      { status: 403 }
    );
  } else if (eraporAccess.scope === "homeroom") {
    const [targetStudent] = await db
      .select({ id: students.id, kelas: students.kelas })
      .from(students)
      .where(eq(students.id, studentId))
      .limit(1);

    if (
      targetStudent &&
      !canAccessEraporClass(eraporAccess, targetStudent.kelas)
    ) {
      return NextResponse.json(
        {
          error:
            "Akses ditolak: Anda hanya dapat melihat rapor siswa di kelas binaan Anda",
        },
        { status: 403 }
      );
    }
  }

  const { searchParams } = new URL(request.url);
  const periode = searchParams.get("periode") || undefined;

  try {
    const reportCard = await getStudentReportCard(studentId, periode);
    if (!reportCard) {
      return NextResponse.json(
        { error: "Data rapor siswa tidak ditemukan" },
        { status: 404 }
      );
    }

    // Untuk portal siswa: kunci lembar rapor sebelum berstatus "Diterbitkan"
    if (isSelfStudent && !canStudentPrintErapor(reportCard.statusRapor)) {
      const jumlahMapelTerisi = reportCard.subjects.filter(
        (s) => s.nilaiAkhir !== null
      ).length;
      return NextResponse.json({
        locked: true,
        statusRapor: reportCard.statusRapor,
        periode: reportCard.periode,
        periodeDisplay: reportCard.periodeDisplay,
        defaultKkm: reportCard.defaultKkm,
        waliKelas: reportCard.waliKelas,
        student: reportCard.student,
        totalMapel: reportCard.subjects.length,
        jumlahMapelTerisi,
      });
    }

    return NextResponse.json({
      locked: false,
      ...reportCard,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Gagal memuat data rapor siswa";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

