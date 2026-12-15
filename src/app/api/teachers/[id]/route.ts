import { NextRequest, NextResponse } from "next/server";
import { parseJsonBody, teacherUpdateSchema } from "@/lib/api-validation";
import { db } from "@/db";
import {
  teachers,
  classes,
  extracurriculars,
  libraryLoans,
  lmsMaterials,
  lmsAssignments,
  madingPosts,
  teacherEvaluationReceipts,
  teacherEvaluationResponses,
} from "@/db/schema";
import { and, eq, inArray, or } from "drizzle-orm";
import { getRequestAuth } from "@/lib/rbac-server";
import { ensureExtracurricularTables } from "@/lib/ekskul-db";
import { ensureLibraryTables } from "@/lib/library-db";
import { ensureLmsTables } from "@/lib/lms-db";
import { ensureMadingTables } from "@/lib/mading-db";
import { ensureEvaluationTables } from "@/lib/evaluations-db";
import { cleanupMadingCoverIfUnreferenced } from "@/lib/mading-server";
import type { MadingStorageProvider } from "@/lib/mading";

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
      ensureLmsTables(),
      ensureMadingTables(),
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
        await tx
          .update(lmsMaterials)
          .set({ teacherName: updatedTeacher.namaLengkap })
          .where(eq(lmsMaterials.teacherId, id))
          .run();
        await tx
          .update(lmsAssignments)
          .set({ teacherName: updatedTeacher.namaLengkap })
          .where(eq(lmsAssignments.teacherId, id))
          .run();
        if (updatedTeacher.userId) {
          await tx
            .update(madingPosts)
            .set({ authorName: updatedTeacher.namaLengkap })
            .where(eq(madingPosts.authorUserId, updatedTeacher.userId))
            .run();
          await tx
            .update(madingPosts)
            .set({ moderatedBy: updatedTeacher.namaLengkap })
            .where(eq(madingPosts.moderatedByUserId, updatedTeacher.userId))
            .run();
        }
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
    if (
      error instanceof Error &&
      error.message === "HAS_PENDING_LIBRARY_OBLIGATION"
    ) {
      return NextResponse.json(
        {
          error:
            "Guru tidak dapat dihapus karena masih memiliki pinjaman buku perpustakaan aktif atau tagihan denda belum lunas. Selesaikan kewajiban perpustakaan terlebih dahulu.",
        },
        { status: 409 }
      );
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
      ensureLmsTables(),
      ensureMadingTables(),
      ensureEvaluationTables(),
    ]);
    let draftMadingCovers: Array<{
      gambarSampul: string | null;
      gambarStorageProvider: string | null;
    }> = [];

    const result = await db.transaction(async (tx) => {
      // Find the teacher first to get their name and userId
      const teacherList = await tx.select().from(teachers).where(eq(teachers.id, id));
      if (teacherList.length === 0) {
        throw new Error("NOT_FOUND");
      }
      const teacher = teacherList[0];

      // Blokir penghapusan guru jika masih memiliki pinjaman perpustakaan aktif atau denda belum lunas
      if (teacher.userId) {
        const blockingLoans = await tx
          .select({
            status: libraryLoans.status,
            statusDenda: libraryLoans.statusDenda,
          })
          .from(libraryLoans)
          .where(
            and(
              eq(libraryLoans.borrowerUserId, teacher.userId),
              or(
                inArray(libraryLoans.status, ["Dipinjam", "Terlambat"]),
                eq(libraryLoans.statusDenda, "Belum Lunas")
              )
            )
          )
          .all();

        if (blockingLoans.length > 0) {
          throw new Error("HAS_PENDING_LIBRARY_OBLIGATION");
        }
      }

      // Unlink subjects & LMS author references (riwayat materi/tugas tetap dipertahankan)
      const { subjects } = await import("@/db/schema");
      await tx.update(subjects).set({ teacherId: null }).where(eq(subjects.teacherId, id));
      await tx
        .update(lmsMaterials)
        .set({ teacherId: null })
        .where(eq(lmsMaterials.teacherId, id));
      await tx
        .update(lmsAssignments)
        .set({ teacherId: null })
        .where(eq(lmsAssignments.teacherId, id));
      // Bersihkan tanda terima dan respons evaluasi milik guru yang dihapus agar bebas orphan
      await tx
        .delete(teacherEvaluationReceipts)
        .where(eq(teacherEvaluationReceipts.teacherId, id));
      await tx
        .delete(teacherEvaluationResponses)
        .where(eq(teacherEvaluationResponses.teacherId, id));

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

      // Delete auth user if it exists (hanya riwayat selesai yang dibersihkan tanpa mengubah stok buku)
      if (teacher.userId) {
        // Bersihkan draf mading milik guru agar tidak menjadi orphan;
        // informasi yang sudah Dipublikasikan dipertahankan sebagai arsip sekolah.
        draftMadingCovers = await tx
          .select({
            gambarSampul: madingPosts.gambarSampul,
            gambarStorageProvider: madingPosts.gambarStorageProvider,
          })
          .from(madingPosts)
          .where(
            and(
              eq(madingPosts.authorUserId, teacher.userId),
              eq(madingPosts.status, "Draf")
            )
          )
          .all();

        await tx
          .delete(madingPosts)
          .where(
            and(
              eq(madingPosts.authorUserId, teacher.userId),
              eq(madingPosts.status, "Draf")
            )
          );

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

    if (draftMadingCovers.length > 0) {
      await Promise.all(
        draftMadingCovers
          .filter((m) => Boolean(m.gambarSampul))
          .map((m) =>
            cleanupMadingCoverIfUnreferenced(
              m.gambarSampul,
              m.gambarStorageProvider as MadingStorageProvider | null
            )
          )
      );
    }

    return NextResponse.json({ success: true, deleted: result });
  } catch (error: unknown) {
    if (error instanceof Error && error.message === "NOT_FOUND") {
      return NextResponse.json({ error: "Guru tidak ditemukan" }, { status: 404 });
    }
    if (
      error instanceof Error &&
      error.message === "HAS_PENDING_LIBRARY_OBLIGATION"
    ) {
      return NextResponse.json(
        {
          error:
            "Guru tidak dapat dihapus karena masih memiliki pinjaman buku perpustakaan aktif atau tagihan denda belum lunas. Selesaikan kewajiban perpustakaan terlebih dahulu.",
        },
        { status: 409 }
      );
    }
    const message = error instanceof Error ? error.message : "Gagal menghapus data guru";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
