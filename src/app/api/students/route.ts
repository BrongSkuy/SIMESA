import { NextRequest, NextResponse } from "next/server";
import { parseJsonBody, studentCreateSchema } from "@/lib/api-validation";
import { db } from "@/db";
import { students } from "@/db/schema";
import { and, eq, like, or } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { getRequestAuth } from "@/lib/rbac-server";
import { normalizeIndonesiaPhone } from "@/lib/whatsapp";

// GET /api/students — list all students with optional search & filter
export async function GET(request: NextRequest) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { access } = authCtx;
  const canReadFullStudents =
    access.canViewMasterData ||
    access.canViewAttendance ||
    access.canViewGrades ||
    access.canViewCounseling ||
    access.canViewViolations ||
    access.canViewExtracurricular;
  const canReadStudents = canReadFullStudents || access.canManageLibrary;
  if (!canReadStudents) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const search = searchParams.get("search") || "";
  const kelas = searchParams.get("kelas") || "";

  const conditions = [];

  if (search) {
    conditions.push(
      or(
        like(students.namaLengkap, `%${search}%`),
        like(students.nis, `%${search}%`)
      )
    );
  }

  if (kelas && kelas !== "all") {
    conditions.push(eq(students.kelas, kelas));
  }

  const whereClause =
    conditions.length === 0
      ? undefined
      : conditions.length === 1
        ? conditions[0]
        : and(...conditions);

  if (!canReadFullStudents) {
    const librarySafeResult = whereClause
      ? await db
          .select({
            id: students.id,
            userId: students.userId,
            nis: students.nis,
            namaLengkap: students.namaLengkap,
            kelas: students.kelas,
            angkatan: students.angkatan,
            jenisKelamin: students.jenisKelamin,
            status: students.status,
          })
          .from(students)
          .where(whereClause)
          .all()
      : await db
          .select({
            id: students.id,
            userId: students.userId,
            nis: students.nis,
            namaLengkap: students.namaLengkap,
            kelas: students.kelas,
            angkatan: students.angkatan,
            jenisKelamin: students.jenisKelamin,
            status: students.status,
          })
          .from(students)
          .all();

    return NextResponse.json(librarySafeResult);
  }

  const result = whereClause
    ? await db.select().from(students).where(whereClause).all()
    : await db.select().from(students).all();

  return NextResponse.json(result);
}

// POST /api/students — create a new student
export async function POST(request: NextRequest) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canEditMasterData) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const parsed = await parseJsonBody(request, studentCreateSchema);
    if (!parsed.success) return parsed.response;
    const { nis, namaLengkap, kelas, angkatan, jenisKelamin, foto, namaOrtu, noWaOrtu, waOptIn } = parsed.data;
    const normalizedWa = noWaOrtu ? normalizeIndonesiaPhone(noWaOrtu) : null;
    if (noWaOrtu && !normalizedWa) {
      return NextResponse.json(
        { error: "Format nomor WhatsApp orang tua tidak valid" },
        { status: 400 }
      );
    }

    const existingStudent = await db.select().from(students).where(eq(students.nis, nis));
    if (existingStudent.length > 0) {
      return NextResponse.json(
        { error: "Siswa dengan NIS tersebut sudah terdaftar di sistem" },
        { status: 400 }
      );
    }

    // Create auth user for the student
    const newUser = await auth.api.signUpEmail({
      body: {
        email: `${nis}@siswa.sekolah.id`,
        password: nis, // default password = NIS
        name: namaLengkap,
        username: nis,
        appRole: "SISWA",
      },
    });

    if (foto) {
      const { user } = await import("@/db/auth-schema");
      await db
        .update(user)
        .set({ image: foto })
        .where(eq(user.id, newUser.user.id))
        .run();
    }

    // Create student profile
    const [student] = await db
      .insert(students)
      .values({
        userId: newUser.user.id,
        nis,
        namaLengkap,
        kelas,
        angkatan,
        jenisKelamin,
        foto: foto || null,
        status: "aktif",
        namaOrtu: namaOrtu || null,
        noWaOrtu: normalizedWa,
        waOptIn: waOptIn ?? true,
      })
      .returning();

    return NextResponse.json(student, { status: 201 });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Gagal menambahkan siswa";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
