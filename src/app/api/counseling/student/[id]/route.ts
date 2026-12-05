import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { students } from "@/db/schema";
import { eq, or } from "drizzle-orm";
import { getRequestAuth } from "@/lib/rbac-server";
import { getStudentCounselingProfile } from "@/lib/counseling-server";

// GET /api/counseling/student/[id] — Mengambil profil pembinaan konseling terpadu per siswa
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const authCtx = await getRequestAuth();
    if (!authCtx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const { session, access } = authCtx;

    const { id } = await params;
    const username = (session.user as Record<string, unknown>)?.username as string | undefined;

    if (id !== "me" && !access.canViewCounseling) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    let targetStudentId = id;
    if (id === "me") {
      const conditions = [eq(students.userId, session.user.id)];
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
          { error: "Profil data siswa tidak ditemukan untuk akun ini" },
          { status: 404 }
        );
      }
      targetStudentId = student.id;
    }

    const canViewConfidential =
      id !== "me" && authCtx.access.canViewConfidentialCounseling;

    const profile = await getStudentCounselingProfile(targetStudentId, canViewConfidential);
    if (!profile) {
      return NextResponse.json({ error: "Data siswa tidak ditemukan" }, { status: 404 });
    }

    return NextResponse.json(profile);
  } catch (error) {
    console.error("Error fetching student counseling profile:", error);
    return NextResponse.json(
      { error: "Gagal mengambil profil bimbingan konseling siswa" },
      { status: 500 }
    );
  }
}
