import { NextRequest, NextResponse } from "next/server";
import { parseJsonBody, teacherCreateSchema } from "@/lib/api-validation";
import { db } from "@/db";
import { teachers } from "@/db/schema";
import { like, or, eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { getRequestAuth } from "@/lib/rbac-server";

// GET /api/teachers — list all teachers
export async function GET(request: NextRequest) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!authCtx.access.canViewMasterData) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const search = searchParams.get("search") || "";

  let query = db.select().from(teachers);

  if (search) {
    query = query.where(
      or(
        like(teachers.namaLengkap, `%${search}%`),
        like(teachers.nip, `%${search}%`)
      )
    ) as typeof query;
  }

  const result = await query.all();

  return NextResponse.json(result);
}

// POST /api/teachers — create a new teacher
export async function POST(request: NextRequest) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canEditMasterData) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const parsed = await parseJsonBody(request, teacherCreateSchema);
    if (!parsed.success) return parsed.response;
    const { nip, namaLengkap, jenisKelamin, foto } = parsed.data;

    // Check explicit existing auth to prevent crash or dangling rows
    const { user } = await import("@/db/auth-schema");
    const existingAuth = await db
      .select()
      .from(user)
      .where(or(eq(user.username, nip), eq(user.email, `${nip}@sekolah.id`)));
    if (existingAuth.length > 0) {
      return NextResponse.json(
        { error: "Username atau NIP sudah dipakai di sistem authentikasi. Harap gunakan NIP lain." },
        { status: 400 }
      );
    }

    const newUser = await auth.api.signUpEmail({
      body: {
        email: `${nip}@sekolah.id`,
        password: nip, // default password set to NIP
        name: namaLengkap,
        username: nip,
        appRole: "GURU",
      },
    });

    try {
      if (foto) {
        await db.update(user).set({ image: foto }).where(eq(user.id, newUser.user.id)).run();
      }

      const [teacher] = await db
        .insert(teachers)
        .values({
          userId: newUser.user.id,
          nip,
          namaLengkap,
          jenisKelamin: jenisKelamin || "L",
          status: "aktif",
          foto: foto || null,
        })
        .returning();

      return NextResponse.json(teacher, { status: 201 });
    } catch (insertError) {
      await db.delete(user).where(eq(user.id, newUser.user.id)).run();
      throw insertError;
    }
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Gagal menambahkan guru";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
