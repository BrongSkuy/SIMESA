import { NextRequest, NextResponse } from "next/server";
import { parseJsonBody, teacherUpdateSchema } from "@/lib/api-validation";
import { db } from "@/db";
import { teachers, classes, extracurriculars, libraryBooks, libraryLoans } from "@/db/schema";
import { and, eq, inArray } from "drizzle-orm";
import { getRequestAuth } from "@/lib/rbac-server";
import { ensureExtracurricularTables } from "@/lib/ekskul-db";
import { ensureLibraryTables } from "@/lib/library-db";

// PUT /api/teachers/[id] — update teacher
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canEditMasterData) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;
  const parsed = await parseJsonBody(request, teacherUpdateSchema);
  if (!parsed.success) return parsed.response;
  const body = parsed.data;

  try {
    await Promise.all([
      ensureExtracurricularTables(),
      ensureLibraryTables(),
    ]);
    const updated = await db.transaction(async (tx) => {
      const [oldTeacher] = await tx
        .select()
        .from(teachers)
        .where(eq(teachers.id, id))
        .all();

      if (!oldTeacher) {
        throw new Error("NOT_FOUND");
      }

      if (body.nip && body.nip !== oldTeacher.nip) {
        const existingWithNip = await tx
          .select()
          .from(teachers)
          .where(eq(teachers.nip, body.nip))
          .all();
        if (existingWithNip.some((t) => t.id !== id)) {
          throw new Error("DUPLICATE_NIP");
        }
      }

      // Build update payload — include nip only if provided
      const updatePayload: Record<string, unknown> = {
        namaLengkap: body.namaLengkap,
        status: body.status,
      };
      if (body.nip) {
        updatePayload.nip = body.nip;
      }
      if (body.jenisKelamin) {
        updatePayload.jenisKelamin = body.jenisKelamin;
      }
      if (body.foto !== undefined) {
        updatePayload.foto = body.foto;
      }

      const [updatedTeacher] = await tx
        .update(teachers)
        .set(updatePayload)
        .where(eq(teachers.id, id))
        .returning();

      if (!updatedTeacher) {
        throw new Error("NOT_FOUND");
      }

      // Sync classes.waliKelas & extracurriculars.pembinaNama if teacher's name changed
      if (
        body.namaLengkap &&
        oldTeacher.namaLengkap !== updatedTeacher.namaLengkap
      ) {
        await tx
          .update(classes)
          .set({ waliKelas: updatedTeacher.namaLengkap })
          .where(eq(classes.waliKelas, oldTeacher.namaLengkap))
          .run();
        if (updatedTeacher.userId) {
          await tx
            .update(extracurriculars)
            .set({ pembinaNama: updatedTeacher.namaLengkap, updatedAt: Date.now() })
            .where(eq(extracurriculars.pembinaUserId, updatedTeacher.userId))
            .run();
        }
        await tx
          .update(extracurriculars)
          .set({ pembinaNama: updatedTeacher.namaLengkap, updatedAt: Date.now() })
          .where(eq(extracurriculars.pembinaNama, oldTeacher.namaLengkap))
          .run();
      }

      // Sync auth user table: name, username (NIP), email, image (foto), and banned status
      if (updatedTeacher.userId) {
        const { user, session: sessionTable } = await import("@/db/auth-schema");
        const isNonaktif = updatedTeacher.status === "nonaktif";
        const userUpdate: Record<string, unknown> = {
          name: updatedTeacher.namaLengkap,
          username: updatedTeacher.nip,
          displayUsername: updatedTeacher.nip,
          email: `${updatedTeacher.nip}@sekolah.id`,
          banned: isNonaktif,
        };
        if (updatedTeacher.foto !== undefined) {
          userUpdate.image = updatedTeacher.foto;
        }
        await tx
          .update(user)
          .set(userUpdate)
          .where(eq(user.id, updatedTeacher.userId))
          .run();

        if (isNonaktif) {
          await tx
            .delete(sessionTable)
            .where(eq(sessionTable.userId, updatedTeacher.userId))
            .run();
        }
      }

      return updatedTeacher;
    });

    return NextResponse.json(updated);
  } catch (error: unknown) {
    if (error instanceof Error && error.message === "NOT_FOUND") {
      return NextResponse.json({ error: "Guru tidak ditemukan" }, { status: 404 });
    }
    if (error instanceof Error && error.message === "DUPLICATE_NIP") {
      return NextResponse.json(
        { error: "NIP tersebut sudah terdaftar untuk guru lain" },
        { status: 400 }
      );
    }
    const message = error instanceof Error ? error.message : "Gagal mengupdate data guru";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

// DELETE /api/teachers/[id] — delete teacher
export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canEditMasterData) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;

  try {
    await Promise.all([
      ensureExtracurricularTables(),
      ensureLibraryTables(),
    ]);
    const result = await db.transaction(async (tx) => {
      // Find the teacher first to get their name and userId
      const teacherList = await tx.select().from(teachers).where(eq(teachers.id, id));
      if (teacherList.length === 0) {
        throw new Error("NOT_FOUND");
      }
      const teacher = teacherList[0];

      // Unlink subjects
      const { subjects } = await import("@/db/schema");
      await tx.update(subjects).set({ teacherId: null }).where(eq(subjects.teacherId, id));

      // Cleanup classes.waliKelas & extracurriculars pembina references
      await tx
        .update(classes)
        .set({ waliKelas: null })
        .where(eq(classes.waliKelas, teacher.namaLengkap))
        .run();
      if (teacher.userId) {
        await tx
          .update(extracurriculars)
          .set({ pembinaUserId: null, pembinaNama: null, updatedAt: Date.now() })
          .where(eq(extracurriculars.pembinaUserId, teacher.userId))
          .run();
      }
      await tx
        .update(extracurriculars)
        .set({ pembinaUserId: null, pembinaNama: null, updatedAt: Date.now() })
        .where(eq(extracurriculars.pembinaNama, teacher.namaLengkap))
        .run();

      // Delete auth user if it exists
      if (teacher.userId) {
        const activeBookLoans = await tx
          .select({ bookId: libraryLoans.bookId })
          .from(libraryLoans)
          .where(
            and(
              eq(libraryLoans.borrowerUserId, teacher.userId),
              inArray(libraryLoans.status, ["Dipinjam", "Terlambat"])
            )
          )
          .all();

        for (const activeLoan of activeBookLoans) {
          const [book] = await tx
            .select({
              id: libraryBooks.id,
              stokTotal: libraryBooks.stokTotal,
              stokTersedia: libraryBooks.stokTersedia,
            })
            .from(libraryBooks)
            .where(eq(libraryBooks.id, activeLoan.bookId))
            .limit(1);
          if (book) {
            await tx
              .update(libraryBooks)
              .set({
                stokTersedia: Math.min(book.stokTotal, book.stokTersedia + 1),
                updatedAt: new Date().toISOString(),
              })
              .where(eq(libraryBooks.id, book.id));
          }
        }

        await tx
          .delete(libraryLoans)
          .where(eq(libraryLoans.borrowerUserId, teacher.userId));

        const { user, session: sessionTable } = await import("@/db/auth-schema");
        // Also revoke sessions just in case
        await tx.delete(sessionTable).where(eq(sessionTable.userId, teacher.userId));
        await tx.delete(user).where(eq(user.id, teacher.userId));
      }

      // Finally delete the teacher profile
      const [deleted] = await tx
        .delete(teachers)
        .where(eq(teachers.id, id))
        .returning();

      return deleted;
    });

    return NextResponse.json({ success: true, deleted: result });
  } catch (error: unknown) {
    if (error instanceof Error && error.message === "NOT_FOUND") {
      return NextResponse.json({ error: "Guru tidak ditemukan" }, { status: 404 });
    }
    const message = error instanceof Error ? error.message : "Gagal menghapus data guru";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
