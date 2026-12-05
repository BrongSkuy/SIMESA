import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { students } from "@/db/schema";
import { eq, or } from "drizzle-orm";
import { getStudentDisciplinaryProfile } from "@/lib/violations-server";
import { getRequestAuth } from "@/lib/rbac-server";

interface Params {
  params: Promise<{ id: string }>;
}

// GET /api/violations/student/[id] — Transkrip profil buku poin & kedisiplinan siswa
export async function GET(_req: NextRequest, { params }: Params) {
  try {
    const authCtx = await getRequestAuth();
    if (!authCtx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const { session, access } = authCtx;

    const { id } = await params;
    if (
      id !== "me" &&
      !access.canViewViolations &&
      !access.canViewCounseling
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    let targetStudentId = id;

    // Jika parameter id adalah "me", cari studentId berdasarkan userId atau fallback NIS === username
    if (id === "me") {
      const username = (session.user as Record<string, unknown>)?.username as
        | string
        | undefined;
      const conditions = [eq(students.userId, session.user.id)];
      if (username) {
        conditions.push(eq(students.nis, username));
      }
      const [student] = await db
        .select()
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

    const profile = await getStudentDisciplinaryProfile(targetStudentId);

    if (!profile) {
      return NextResponse.json(
        { error: "Data siswa tidak ditemukan" },
        { status: 404 }
      );
    }

    return NextResponse.json(profile);
  } catch (error) {
    console.error("Error fetching student disciplinary profile:", error);
    return NextResponse.json(
      { error: "Gagal mengambil data profil kedisiplinan siswa" },
      { status: 500 }
    );
  }
}

