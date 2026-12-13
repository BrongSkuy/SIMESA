import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { lmsAssignments, lmsSubmissions, students } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getRequestAuth, getRequestIp } from "@/lib/rbac-server";
import {
  lmsSubmissionGradeSchema,
  parseJsonBody,
} from "@/lib/api-validation";
import { logActivity } from "@/lib/audit-server";
import { ensureLmsTables } from "@/lib/lms-db";
import { authorizeLmsSubjectScope } from "@/lib/lms-server";

// PATCH /api/lms/submissions/[id]/grade — penilaian tugas siswa oleh Guru pengampu / Admin
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canManageLms) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;
  const parsed = await parseJsonBody(request, lmsSubmissionGradeSchema);
  if (!parsed.success) return parsed.response;
  const { nilai, umpanBalik } = parsed.data;

  try {
    await ensureLmsTables();

    const [submission] = await db
      .select()
      .from(lmsSubmissions)
      .where(eq(lmsSubmissions.id, id))
      .limit(1);

    if (!submission) {
      return NextResponse.json(
        { error: "Data pengumpulan tugas siswa tidak ditemukan." },
        { status: 404 }
      );
    }

    const [assignment] = await db
      .select()
      .from(lmsAssignments)
      .where(eq(lmsAssignments.id, submission.assignmentId))
      .limit(1);

    if (!assignment) {
      return NextResponse.json(
        { error: "Tugas induk tidak ditemukan." },
        { status: 404 }
      );
    }

    const scopeCheck = await authorizeLmsSubjectScope(
      authCtx,
      assignment.kelas,
      assignment.mapel,
      "write"
    );
    if (!scopeCheck.ok) {
      return NextResponse.json(
        { error: scopeCheck.error },
        { status: scopeCheck.status }
      );
    }

    if (nilai < 0 || nilai > assignment.skorMaksimal) {
      return NextResponse.json(
        {
          error: `Nilai harus berada di rentang 0 sampai ${assignment.skorMaksimal}.`,
        },
        { status: 400 }
      );
    }

    const nowIso = new Date().toISOString();
    const graderName =
      authCtx.session.user.name || scopeCheck.teacherName || "Guru Pengampu";

    const [updated] = await db
      .update(lmsSubmissions)
      .set({
        nilai: Number(nilai.toFixed(2)),
        umpanBalik: umpanBalik ?? null,
        status: "Dinilai",
        gradedBy: graderName,
        gradedByUserId: authCtx.userId,
        gradedAt: nowIso,
        updatedAt: nowIso,
      })
      .where(eq(lmsSubmissions.id, id))
      .returning();

    const [student] = await db
      .select({ namaLengkap: students.namaLengkap, nis: students.nis })
      .from(students)
      .where(eq(students.id, submission.studentId))
      .limit(1);

    await logActivity({
      userId: authCtx.userId,
      userName: graderName,
      userRole: authCtx.primaryRole.toLowerCase(),
      action: "UPDATE",
      module: "LMS",
      targetId: updated.id,
      targetName: student?.namaLengkap || assignment.judul,
      description: `Menilai tugas LMS "${assignment.judul}" milik ${student?.namaLengkap || "siswa"} dengan skor ${updated.nilai} dari ${assignment.skorMaksimal}`,
      details: {
        assignmentId: assignment.id,
        studentId: submission.studentId,
        nilai: updated.nilai,
        skorMaksimal: assignment.skorMaksimal,
      },
      ipAddress: getRequestIp(authCtx.reqHeaders),
    });

    return NextResponse.json(updated);
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Gagal menyimpan nilai tugas LMS";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
