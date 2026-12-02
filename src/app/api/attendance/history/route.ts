import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { attendance, students, academicYears } from "@/db/schema";
import { eq, and, inArray } from "drizzle-orm";
import { DEFAULT_PERIODE } from "@/lib/utils";
import { verifyTeacherSubjectAccess } from "@/lib/teacher-auth";
import { getRequestAuth } from "@/lib/rbac-server";

// GET /api/attendance/history?kelas=..&mapel=..
export async function GET(request: NextRequest) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { userId, allRoles, access } = authCtx;
  if (!access.canViewAttendance) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const kelas = searchParams.get("kelas")?.trim();
  const rawMapel = searchParams.get("mapel")?.trim();

  if (!kelas) {
    return NextResponse.json(
      { error: "Parameter kelas wajib diisi" },
      { status: 400 }
    );
  }

  const isPiketUmum =
    allRoles.includes("GURU_PIKET") && (!rawMapel || rawMapel === "Umum");

  if (!access.isAdmin && !access.isExecutiveReadOnly && !isPiketUmum) {
    const authCheck = await verifyTeacherSubjectAccess(
      userId,
      kelas,
      rawMapel || ""
    );
    if (!authCheck.ok) {
      return NextResponse.json(
        { error: authCheck.error },
        { status: authCheck.status }
      );
    }
  }

  const mapel = rawMapel || "Umum";

  try {
    const [activeYear] = await db
      .select()
      .from(academicYears)
      .where(eq(academicYears.isActive, true));
    const periode = activeYear
      ? `${activeYear.tahunAjaran}-${activeYear.semester}`
      : DEFAULT_PERIODE;

    // 1. Get all active students in the class
    const siswaKelas = await db
      .select({
        id: students.id,
        nis: students.nis,
        nama: students.namaLengkap,
      })
      .from(students)
      .where(and(eq(students.kelas, kelas), eq(students.status, "aktif")))
      .all();

    if (siswaKelas.length === 0) {
      return NextResponse.json({ dates: [], records: [] });
    }

    const studentIds = siswaKelas.map((s) => s.id);

    // 2. Get all attendance records for this period and mapel strictly for students in this class
    const classRecords = await db
      .select()
      .from(attendance)
      .where(
        and(
          eq(attendance.periode, periode),
          eq(attendance.mapel, mapel),
          inArray(attendance.studentId, studentIds)
        )
      )
      .all();

    // 3. Extract unique dates
    const uniqueDates = Array.from(new Set(classRecords.map((r) => r.tanggal))).sort();

    // 4. Index classRecords by studentId-tanggal for O(1) lookups
    const recordMap = new Map<string, string>();
    classRecords.forEach((r) => {
      recordMap.set(`${r.studentId}-${r.tanggal}`, r.status);
    });

    // 5. Aggregate data per student
    const result = siswaKelas.map((siswa) => {
      const history: Record<string, string> = {};
      uniqueDates.forEach((date) => {
        const status = recordMap.get(`${siswa.id}-${date}`);
        history[date] = status || "-"; // "-" if no record for that student on that date
      });

      return {
        id: siswa.id,
        nis: siswa.nis,
        nama: siswa.nama,
        history,
      };
    });

    return NextResponse.json({ dates: uniqueDates, records: result });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Gagal memuat riwayat absensi";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
