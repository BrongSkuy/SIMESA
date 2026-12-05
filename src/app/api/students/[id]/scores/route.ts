import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { students } from "@/db/schema";
import { eq } from "drizzle-orm";
import { buildStudentScoreTranscript } from "@/lib/spk";
import { getRequestAuth } from "@/lib/rbac-server";
import { verifyTeacherClassAccess } from "@/lib/teacher-auth";

export const dynamic = "force-dynamic";
export const revalidate = 0;

// GET /api/students/[id]/scores
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { userId, access } = authCtx;
  if (!access.canViewGrades) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id: studentId } = await params;

  // Find student profile
  const [student] = await db
    .select()
    .from(students)
    .where(eq(students.id, studentId));

  if (!student) {
    return NextResponse.json(
      { error: "Profil siswa tidak ditemukan" },
      { status: 404 }
    );
  }

  // Non-admin/non-executive teachers may only read transcripts for classes they teach or homeroom
  if (!access.isAdmin && !access.isExecutiveReadOnly) {
    const classAuth = await verifyTeacherClassAccess(userId, student.kelas);
    if (!classAuth.ok) {
      return NextResponse.json(
        { error: classAuth.error },
        { status: classAuth.status }
      );
    }
  }

  try {
    const transcript = await buildStudentScoreTranscript(student, {
      allowUnpublishedSpk: access.isAdmin || access.isExecutiveReadOnly,
    });
    return NextResponse.json(transcript);
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Gagal memuat nilai siswa";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
