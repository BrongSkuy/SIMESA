import { NextRequest, NextResponse } from "next/server";
import { getRequestAuth } from "@/lib/rbac-server";
import { ensureLmsTables } from "@/lib/lms-db";
import {
  computeLmsKpiStats,
  getActivePeriodeServer,
  getAllSchoolLmsScope,
  getStudentClassSubjectsWithTeachers,
  getStudentProfileForLms,
  getTeacherLmsScope,
} from "@/lib/lms-server";
import type { LmsContextResponse } from "@/lib/lms";

// GET /api/lms/context?periode=...
export async function GET(request: NextRequest) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canViewLms) {
    return NextResponse.json(
      { error: "Akses ditolak. Peran Anda tidak memiliki akses ke modul LMS." },
      { status: 403 }
    );
  }

  try {
    await ensureLmsTables();
    const { activePeriode, availablePeriodes } = await getActivePeriodeServer();
    const requestedPeriode =
      request.nextUrl.searchParams.get("periode")?.trim() || activePeriode;
    const periodeFilter =
      requestedPeriode === "all" ? undefined : requestedPeriode;

    if (authCtx.access.isAdmin || authCtx.access.isExecutiveReadOnly) {
      const roleMode = authCtx.access.isAdmin ? "admin" : "executive";
      const { scope, allClasses, allSubjects } = await getAllSchoolLmsScope();
      const stats = await computeLmsKpiStats({
        roleMode,
        periode: periodeFilter,
      });

      const payload: LmsContextResponse = {
        roleMode,
        readOnly: !authCtx.access.isAdmin,
        activePeriode,
        availablePeriodes,
        hasTeachingAssignment: true,
        teachingScope: scope,
        classes: allClasses,
        subjects: allSubjects,
        studentProfile: null,
        stats,
      };
      return NextResponse.json(payload);
    }

    if (authCtx.access.canSubmitLms) {
      const stu = await getStudentProfileForLms(authCtx.userId, false);
      if (!stu.ok) {
        return NextResponse.json({ error: stu.error }, { status: stu.status });
      }
      const { subjects: studentSubjects, subjectTeachers } =
        await getStudentClassSubjectsWithTeachers(stu.student.kelas);
      const stats = await computeLmsKpiStats({
        roleMode: "siswa",
        periode: periodeFilter,
        student: stu.student,
      });

      const payload: LmsContextResponse = {
        roleMode: "siswa",
        readOnly: stu.student.status !== "aktif",
        activePeriode,
        availablePeriodes,
        hasTeachingAssignment: false,
        teachingScope: [],
        classes: [stu.student.kelas],
        subjects: studentSubjects,
        subjectTeachers,
        studentProfile: {
          id: stu.student.id,
          nis: stu.student.nis,
          namaLengkap: stu.student.namaLengkap,
          kelas: stu.student.kelas,
          status: stu.student.status,
        },
        stats,
      };
      return NextResponse.json(payload);
    }

    // Peran Guru (termasuk Wali Kelas, Guru BK, Guru Piket, Pembina Ekskul yang punya mapel)
    const { scope } = await getTeacherLmsScope(authCtx.userId);
    const teacherClasses = Array.from(new Set(scope.map((s) => s.kelas))).sort(
      (a, b) => a.localeCompare(b, "id", { numeric: true })
    );
    const teacherSubjects = Array.from(new Set(scope.map((s) => s.mapel))).sort(
      (a, b) => a.localeCompare(b, "id")
    );
    const stats = await computeLmsKpiStats({
      roleMode: "guru",
      periode: periodeFilter,
      teachingScope: scope,
    });

    const payload: LmsContextResponse = {
      roleMode: "guru",
      readOnly: scope.length === 0,
      activePeriode,
      availablePeriodes,
      hasTeachingAssignment: scope.length > 0,
      teachingScope: scope,
      classes: teacherClasses,
      subjects: teacherSubjects,
      studentProfile: null,
      stats,
    };
    return NextResponse.json(payload);
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Gagal memuat konteks LMS";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
