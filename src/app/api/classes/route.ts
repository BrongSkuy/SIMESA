import { NextRequest, NextResponse } from "next/server";
import { parseJsonBody, classCreateSchema } from "@/lib/api-validation";
import { db } from "@/db";
import { classes, students, teachers } from "@/db/schema";
import { userRoles } from "@/db/auth-schema";
import { and, eq, sql } from "drizzle-orm";
import { parseRoleMetadata } from "@/lib/rbac";
import { getRequestAuth } from "@/lib/rbac-server";

// GET /api/classes — list all classes
export async function GET() {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const result = await db
    .select({
      id: classes.id,
      namaKelas: classes.namaKelas,
      tingkat: classes.tingkat,
      waliKelas: classes.waliKelas,
      jumlahSiswa: sql<number>`count(${students.id})`.mapWith(Number),
    })
    .from(classes)
    .leftJoin(students, eq(classes.namaKelas, students.kelas))
    .groupBy(classes.id)
    .all();

  return NextResponse.json(result);
}

// POST /api/classes — create a new class
export async function POST(request: NextRequest) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canEditMasterData) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const parsed = await parseJsonBody(request, classCreateSchema);
    if (!parsed.success) return parsed.response;
    const { namaKelas, tingkat, waliKelas } = parsed.data;

    const allClasses = await db.select().from(classes).all();
    const duplicate = allClasses.find(
      (c) => c.namaKelas.toLowerCase().trim() === namaKelas.toLowerCase()
    );
    if (duplicate) {
      return NextResponse.json(
        { error: `Kelas '${namaKelas}' sudah terdaftar` },
        { status: 400 }
      );
    }

    const newClass = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(classes)
        .values({
          namaKelas,
          tingkat,
          waliKelas: waliKelas || null,
        })
        .returning();

      // Sinkronkan peran WALI_KELAS di user_roles bila guru wali ditemukan
      if (waliKelas && waliKelas.trim()) {
        const allTeachers = await tx.select().from(teachers).all();
        const matchedTeacher = allTeachers.find(
          (t) =>
            t.namaLengkap.trim().toLowerCase() ===
            waliKelas.trim().toLowerCase()
        );
        if (matchedTeacher?.userId) {
          const existingWali = await tx
            .select()
            .from(userRoles)
            .where(
              and(
                eq(userRoles.userId, matchedTeacher.userId),
                eq(userRoles.role, "WALI_KELAS")
              )
            )
            .all();
          const metaStr = JSON.stringify({ kelas: namaKelas });
          if (existingWali.length > 0) {
            const oldMeta = parseRoleMetadata(existingWali[0].metadata);
            await tx
              .update(userRoles)
              .set({ metadata: JSON.stringify({ ...oldMeta, kelas: namaKelas }) })
              .where(eq(userRoles.id, existingWali[0].id));
          } else {
            await tx.insert(userRoles).values({
              userId: matchedTeacher.userId,
              role: "WALI_KELAS",
              metadata: metaStr,
            });
          }
        }
      }

      return created;
    });

    return NextResponse.json(newClass, { status: 201 });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Gagal menambahkan kelas";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
