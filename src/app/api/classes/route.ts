import { NextRequest, NextResponse } from "next/server";
import { parseJsonBody, classCreateSchema } from "@/lib/api-validation";
import { db } from "@/db";
import { classes, students } from "@/db/schema";
import { eq, sql } from "drizzle-orm";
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

    const [newClass] = await db
      .insert(classes)
      .values({
        namaKelas,
        tingkat,
        waliKelas: waliKelas || null,
      })
      .returning();

    return NextResponse.json(newClass, { status: 201 });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Gagal menambahkan kelas";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
