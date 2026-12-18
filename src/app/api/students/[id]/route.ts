import { NextRequest, NextResponse } from "next/server";
import { parseJsonBody, studentUpdateSchema } from "@/lib/api-validation";
import { db } from "@/db";
import {
  students,
  attendance,
  spkScores,
  spkResults,
  studentViolations,
  warningLetters,
  studentStatementLetters,
  counselingSessions,
  studentMonitoringLogs,
  dispensationLetters,
  homeVisitLetters,
  studentReportNotes,
  whatsappLogs,
  parentAcknowledgements,
  extracurricularEnrollments,
  libraryLoans,
  lmsSubmissions,
  madingPosts,
  teacherEvaluationReceipts,
} from "@/db/schema";
import { and, eq, inArray, or } from "drizzle-orm";
import { getRequestAuth } from "@/lib/rbac-server";
import { logActivity } from "@/lib/audit-server";
import { syncPublishedSpkSnapshotIfActive } from "@/lib/spk";
import { normalizeIndonesiaPhone } from "@/lib/whatsapp";
import { ensureParentAcknowledgementsTable } from "@/lib/parent-monitoring-db";
import { ensureExtracurricularTables } from "@/lib/ekskul-db";
import { ensureLibraryTables } from "@/lib/library-db";
import { ensureLmsTables } from "@/lib/lms-db";
import { cleanupLmsFileIfUnreferenced } from "@/lib/lms-server";
import type { LmsStorageProvider } from "@/lib/lms";
import { ensureMadingTables } from "@/lib/mading-db";
import { ensureEvaluationTables } from "@/lib/evaluations-db";
import { cleanupMadingCoverIfUnreferenced } from "@/lib/mading-server";
import type { MadingStorageProvider } from "@/lib/mading";

// PUT /api/students/[id] — update student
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
  const { session, primaryRole, reqHeaders } = authCtx;

  const { id } = await params;
  const parsed = await parseJsonBody(request, studentUpdateSchema);
  if (!parsed.success) return parsed.response;
  const body = parsed.data;

  try {
    // Build update payload — include nis only if provided
    const updatePayload: Record<string, unknown> = {
      namaLengkap: body.namaLengkap,
      kelas: body.kelas,
      angkatan: body.angkatan,
      jenisKelamin: body.jenisKelamin,
      status: body.status,
    };
    if (body.foto !== undefined) {
      updatePayload.foto = body.foto;
    }
    if (body.namaOrtu !== undefined) {
      updatePayload.namaOrtu = body.namaOrtu?.trim() || null;
    }
    if (body.noWaOrtu !== undefined) {
      if (body.noWaOrtu && body.noWaOrtu.trim() !== "") {
        const normalizedWa = normalizeIndonesiaPhone(body.noWaOrtu);
        if (!normalizedWa) {
          return NextResponse.json(
            { error: "Format nomor WhatsApp orang tua tidak valid" },
            { status: 400 }
          );
        }
        updatePayload.noWaOrtu = normalizedWa;
      } else {
        updatePayload.noWaOrtu = null;
      }
    }
    if (body.waOptIn !== undefined) {
      updatePayload.waOptIn = body.waOptIn;
    }
    if (body.nis) {
      // Check duplicate NIS
      const existingWithNis = await db
        .select()
        .from(students)
        .where(eq(students.nis, body.nis))
        .all();
      const duplicate = existingWithNis.find((s) => s.id !== id);
      if (duplicate) {
        return NextResponse.json({ error: "NIS sudah terdaftar untuk siswa lain" }, { status: 400 });
      }
      updatePayload.nis = body.nis;
    }

    const [oldStudent] = await db
      .select()
      .from(students)
      .where(eq(students.id, id))
      .limit(1);

    if (!oldStudent) {
      return NextResponse.json({ error: "Siswa tidak ditemukan" }, { status: 404 });
    }

    await ensureMadingTables();

    const updated = await db.transaction(async (tx) => {
      const [row] = await tx
        .update(students)
        .set(updatePayload)
        .where(eq(students.id, id))
        .returning();

      // Sync kelas baru ke spkResults bila siswa pindah kelas
      if (oldStudent.kelas !== row.kelas) {
        await tx
          .update(spkResults)
          .set({ kelas: row.kelas })
          .where(eq(spkResults.studentId, id));
      }

      // Sync auth user table: name, username (NIS), email, image (foto), and banned status
      if (row.userId) {
        const { user, session: sessionTable } = await import("@/db/auth-schema");
        const isNonaktif = row.status === "nonaktif";
        const userUpdate: Record<string, unknown> = {
          name: row.namaLengkap,
          username: row.nis,
          displayUsername: row.nis,
          email: `${row.nis}@siswa.sekolah.id`,
          banned: isNonaktif,
        };
        if (row.foto !== undefined) {
          userUpdate.image = row.foto;
        }
        await tx
          .update(user)
          .set(userUpdate)
          .where(eq(user.id, row.userId))
          .run();

        if (isNonaktif) {
          await tx
            .delete(sessionTable)
            .where(eq(sessionTable.userId, row.userId))
            .run();
        }

        // Sinkronkan nama penulis mading siswa jika nama lengkap atau kelas berubah
        if (
          oldStudent.namaLengkap !== row.namaLengkap ||
          oldStudent.kelas !== row.kelas
        ) {
          await tx
            .update(madingPosts)
            .set({ authorName: `${row.namaLengkap} (${row.kelas})` })
            .where(eq(madingPosts.authorUserId, row.userId))
            .run();
        }
      }

      return row;
    });

    if (
      oldStudent.status !== updated.status ||
      oldStudent.kelas !== updated.kelas
    ) {
      await syncPublishedSpkSnapshotIfActive().catch(() => {});
    }

    // Catat ke riwayat aktivitas (audit trail)
    const ipAddress =
      reqHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      reqHeaders.get("x-real-ip") ||
      "127.0.0.1";

    await logActivity({
      userId: session.user.id,
      userName: session.user.name || "Administrator",
      userRole: primaryRole.toLowerCase(),
      action: "UPDATE",
      module: "MANAJEMEN_PENGGUNA",
      targetId: updated.id,
      targetName: updated.namaLengkap,
      description: `Memperbarui profil data siswa ${updated.namaLengkap} di kelas ${updated.kelas}`,
      details: updatePayload,
      ipAddress,
    });

    return NextResponse.json(updated);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Gagal mengupdate data siswa";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

// DELETE /api/students/[id] — delete student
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
  const { session, primaryRole, reqHeaders } = authCtx;

  const { id } = await params;

  try {
    await Promise.all([
      ensureParentAcknowledgementsTable(),
      ensureExtracurricularTables(),
      ensureLibraryTables(),
      ensureLmsTables(),
      ensureMadingTables(),
      ensureEvaluationTables(),
    ]);
    const studentLmsFiles = await db
      .select({
        fileUrl: lmsSubmissions.fileUrl,
        storageProvider: lmsSubmissions.storageProvider,
      })
      .from(lmsSubmissions)
      .where(eq(lmsSubmissions.studentId, id))
      .all();

    let unpublishedMadingCovers: Array<{
      gambarSampul: string | null;
      gambarStorageProvider: string | null;
      gambarPosterDetail: string | null;
      gambarPosterDetailStorageProvider: string | null;
    }> = [];

    const result = await db.transaction(async (tx) => {
      // Find the student first
      const studentList = await tx.select().from(students).where(eq(students.id, id));
      if (studentList.length === 0) {
        throw new Error("NOT_FOUND");
      }
      const student = studentList[0];

      // Blokir penghapusan siswa jika masih memiliki pinjaman perpustakaan aktif atau denda belum lunas
      if (student.userId) {
        const blockingLoans = await tx
          .select({
            status: libraryLoans.status,
            statusDenda: libraryLoans.statusDenda,
          })
          .from(libraryLoans)
          .where(
            and(
              eq(libraryLoans.borrowerUserId, student.userId),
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

      // Cleanup all related module records so no orphan rows remain
      await tx.delete(spkResults).where(eq(spkResults.studentId, id));
      await tx.delete(spkScores).where(eq(spkScores.studentId, id));
      await tx.delete(attendance).where(eq(attendance.studentId, id));
      await tx.delete(warningLetters).where(eq(warningLetters.studentId, id));
      await tx
        .delete(studentStatementLetters)
        .where(eq(studentStatementLetters.studentId, id));
      await tx
        .delete(studentViolations)
        .where(eq(studentViolations.studentId, id));
      await tx
        .delete(dispensationLetters)
        .where(eq(dispensationLetters.studentId, id));
      await tx
        .delete(homeVisitLetters)
        .where(eq(homeVisitLetters.studentId, id));
      await tx
        .delete(studentMonitoringLogs)
        .where(eq(studentMonitoringLogs.studentId, id));
      await tx
        .delete(counselingSessions)
        .where(eq(counselingSessions.studentId, id));
      await tx
        .delete(studentReportNotes)
        .where(eq(studentReportNotes.studentId, id));
      await tx
        .delete(whatsappLogs)
        .where(eq(whatsappLogs.studentId, id));
      await tx
        .delete(parentAcknowledgements)
        .where(eq(parentAcknowledgements.studentId, id));
      await tx
        .delete(extracurricularEnrollments)
        .where(eq(extracurricularEnrollments.studentId, id));
      await tx
        .delete(lmsSubmissions)
        .where(eq(lmsSubmissions.studentId, id));
      // Bersihkan tanda terima evaluasi siswa; respons anonim tetap utuh tanpa studentId
      await tx
        .delete(teacherEvaluationReceipts)
        .where(eq(teacherEvaluationReceipts.studentId, id));

      // Delete auth user if it exists (riwayat pinjaman yang sudah selesai tetap dibersihkan tanpa mengubah stok buku)
      if (student.userId) {
        // Bersihkan karya mading yang belum terbit agar tidak menyisakan orphan di Antrean Moderasi;
        // karya yang sudah Dipublikasikan tetap dipertahankan sebagai arsip literasi sekolah.
        unpublishedMadingCovers = await tx
          .select({
            gambarSampul: madingPosts.gambarSampul,
            gambarStorageProvider: madingPosts.gambarStorageProvider,
            gambarPosterDetail: madingPosts.gambarPosterDetail,
            gambarPosterDetailStorageProvider:
              madingPosts.gambarPosterDetailStorageProvider,
          })
          .from(madingPosts)
          .where(
            and(
              eq(madingPosts.authorUserId, student.userId),
              inArray(madingPosts.status, [
                "Draf",
                "Menunggu Moderasi",
                "Ditolak",
              ])
            )
          )
          .all();

        await tx
          .delete(madingPosts)
          .where(
            and(
              eq(madingPosts.authorUserId, student.userId),
              inArray(madingPosts.status, [
                "Draf",
                "Menunggu Moderasi",
                "Ditolak",
              ])
            )
          );

        await tx
          .delete(libraryLoans)
          .where(eq(libraryLoans.borrowerUserId, student.userId));

        const { user, session: sessionTable, userRoles } = await import(
          "@/db/auth-schema"
        );
        await tx
          .delete(userRoles)
          .where(eq(userRoles.userId, student.userId));
        await tx
          .delete(sessionTable)
          .where(eq(sessionTable.userId, student.userId));
        await tx.delete(user).where(eq(user.id, student.userId));
      }

      // Finally delete the student profile
      const [deleted] = await tx
        .delete(students)
        .where(eq(students.id, id))
        .returning();

      return deleted;
    });

    await Promise.all([
      ...studentLmsFiles
        .filter((f) => Boolean(f.fileUrl))
        .map((f) =>
          cleanupLmsFileIfUnreferenced(
            f.fileUrl,
            f.storageProvider as LmsStorageProvider | null
          )
        ),
      ...unpublishedMadingCovers.flatMap((m) => {
        const tasks: Array<Promise<void>> = [];
        if (m.gambarSampul) {
          tasks.push(
            cleanupMadingCoverIfUnreferenced(
              m.gambarSampul,
              m.gambarStorageProvider as MadingStorageProvider | null
            )
          );
        }
        if (m.gambarPosterDetail) {
          tasks.push(
            cleanupMadingCoverIfUnreferenced(
              m.gambarPosterDetail,
              m.gambarPosterDetailStorageProvider as MadingStorageProvider | null
            )
          );
        }
        return tasks;
      }),
    ]);

    await syncPublishedSpkSnapshotIfActive().catch(() => {});

    // Catat ke riwayat aktivitas (audit trail)
    if (result) {
      const ipAddress =
        reqHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() ||
        reqHeaders.get("x-real-ip") ||
        "127.0.0.1";

      await logActivity({
        userId: session.user.id,
        userName: session.user.name || "Administrator",
        userRole: primaryRole.toLowerCase(),
        action: "DELETE",
        module: "MANAJEMEN_PENGGUNA",
        targetId: id,
        targetName: result.namaLengkap,
        description: `Menghapus data profil siswa ${result.namaLengkap} (NIS: ${result.nis}) dari sistem`,
        details: {
          nis: result.nis,
          namaLengkap: result.namaLengkap,
          kelas: result.kelas,
        },
        ipAddress,
      });
    }

    return NextResponse.json({ success: true, deleted: result });
  } catch (error: unknown) {
    if (error instanceof Error && error.message === "NOT_FOUND") {
      return NextResponse.json({ error: "Siswa tidak ditemukan" }, { status: 404 });
    }
    if (
      error instanceof Error &&
      error.message === "HAS_PENDING_LIBRARY_OBLIGATION"
    ) {
      return NextResponse.json(
        {
          error:
            "Siswa tidak dapat dihapus karena masih memiliki pinjaman buku perpustakaan aktif atau tagihan denda belum lunas. Selesaikan kewajiban perpustakaan terlebih dahulu.",
        },
        { status: 409 }
      );
    }
    const message = error instanceof Error ? error.message : "Gagal menghapus data siswa";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
