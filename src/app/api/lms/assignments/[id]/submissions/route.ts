import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { lmsAssignments, lmsSubmissions, students } from "@/db/schema";
import { and, eq, inArray } from "drizzle-orm";
import { getRequestAuth } from "@/lib/rbac-server";
import { ensureLmsTables } from "@/lib/lms-db";
import { authorizeLmsSubjectScope } from "@/lib/lms-server";
import type {
  LmsStorageProvider,
  LmsStudentSubmissionRow,
} from "@/lib/lms";

// GET /api/lms/assignments/[id]/submissions — daftar lengkap siswa kelas + status pengumpulan
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (
    !authCtx.access.canManageLms &&
    !authCtx.access.isExecutiveReadOnly
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;

  try {
    await ensureLmsTables();
    const [assignment] = await db
      .select()
      .from(lmsAssignments)
      .where(eq(lmsAssignments.id, id))
      .limit(1);

    if (!assignment) {
      return NextResponse.json(
        { error: "Tugas tidak ditemukan" },
        { status: 404 }
      );
    }

    const scopeCheck = await authorizeLmsSubjectScope(
      authCtx,
      assignment.kelas,
      assignment.mapel,
      "read"
    );
    if (!scopeCheck.ok) {
      return NextResponse.json(
        { error: scopeCheck.error },
        { status: scopeCheck.status }
      );
    }

    const [classStudents, submissionRows] = await Promise.all([
      db
        .select()
        .from(students)
        .where(
          and(eq(students.kelas, assignment.kelas), eq(students.status, "aktif"))
        )
        .all(),
      db
        .select()
        .from(lmsSubmissions)
        .where(eq(lmsSubmissions.assignmentId, id))
        .all(),
    ]);

    const subByStudentId = new Map(submissionRows.map((s) => [s.studentId, s]));
    const classStudentIds = new Set(classStudents.map((s) => s.id));

    // Audit Rule 7: Sertakan siswa yang sudah mengumpulkan meskipun pindah kelas
    const extraStudentIds = submissionRows
      .map((s) => s.studentId)
      .filter((sid) => !classStudentIds.has(sid));

    const extraStudents =
      extraStudentIds.length > 0
        ? await db
            .select()
            .from(students)
            .where(inArray(students.id, extraStudentIds))
            .all()
        : [];

    const allStudents = [...classStudents, ...extraStudents].sort((a, b) =>
      a.namaLengkap.localeCompare(b.namaLengkap, "id")
    );

    const rows: LmsStudentSubmissionRow[] = allStudents.map((stu) => {
      const sub = subByStudentId.get(stu.id);
      return {
        studentId: stu.id,
        nis: stu.nis,
        namaLengkap: stu.namaLengkap,
        kelasSaatIni: stu.kelas,
        isTransferredClass: stu.kelas !== assignment.kelas,
        statusSiswa: stu.status,
        submission: sub
          ? {
              ...sub,
              storageProvider:
                (sub.storageProvider as LmsStorageProvider | null) ?? null,
            }
          : null,
      };
    });

    return NextResponse.json({
      assignment: {
        ...assignment,
        lampiranStorageProvider:
          (assignment.lampiranStorageProvider as LmsStorageProvider | null) ??
          null,
      },
      totalSiswaKelas: classStudents.length,
      submittedCount: submissionRows.length,
      gradedCount: submissionRows.filter((s) => s.status === "Dinilai").length,
      lateCount: submissionRows.filter((s) => s.isLate).length,
      rows,
    });
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Gagal memuat daftar pengumpulan tugas";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
