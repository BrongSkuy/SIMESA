import { NextResponse } from "next/server";
import { db } from "@/db";
import {
  students,
  teachers,
  attendance,
  spkScores,
  spkGradingCategories,
  classes,
  subjects,
  spkResults,
  spkPublishStatus,
  leaderboardArchives,
  studentViolations,
  warningLetters,
  studentStatementLetters,
  counselingSessions,
  studentMonitoringLogs,
  dispensationLetters,
  homeVisitLetters,
  studentReportNotes,
  curriculumTargets,
  extracurricularEnrollments,
  extracurriculars,
  whatsappLogs,
  parentAcknowledgements,
  libraryLoans,
  libraryBooks,
  lmsSubmissions,
  lmsAssignments,
  lmsMaterials,
  madingPosts,
  teacherEvaluationPeriods,
  teacherEvaluationReceipts,
  teacherEvaluationResponses,
} from "@/db/schema";
import {
  user,
  session as sessionTable,
  account,
  userRoles,
} from "@/db/auth-schema";
import { inArray } from "drizzle-orm";
import { getRequestAuth, getRequestIp } from "@/lib/rbac-server";
import { logActivity } from "@/lib/audit-server";
import { ensureExtracurricularTables } from "@/lib/ekskul-db";
import { ensureParentAcknowledgementsTable } from "@/lib/parent-monitoring-db";
import { ensureLibraryTables } from "@/lib/library-db";
import { ensureLmsTables } from "@/lib/lms-db";
import { ensureMadingTables } from "@/lib/mading-db";
import { ensureEvaluationTables } from "@/lib/evaluations-db";
import { removePrivateFileIfExists } from "@/lib/file-storage";

// POST /api/system/reset — Reset (delete) all operational data (khusus SUPERADMIN)
export async function POST() {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canResetSystem) {
    return NextResponse.json(
      { error: "Akses ditolak. Reset database hanya dapat dilakukan oleh Superadmin." },
      { status: 403 }
    );
  }

  try {
    await ensureExtracurricularTables();
    await ensureParentAcknowledgementsTable();
    await ensureLibraryTables();
    await ensureLmsTables();
    await ensureMadingTables();
    await ensureEvaluationTables();

    // Kumpulkan daftar berkas E-Book, LMS, & Mading privat agar bisa dibersihkan setelah transaksi reset berhasil
    const [
      uploadedEbooks,
      uploadedLmsMaterials,
      uploadedLmsAssignments,
      uploadedLmsSubmissions,
      uploadedMadingCovers,
    ] = await Promise.all([
      db
        .select({
          ebookUrl: libraryBooks.ebookUrl,
          ebookStorageProvider: libraryBooks.ebookStorageProvider,
        })
        .from(libraryBooks)
        .all(),
      db
        .select({
          fileUrl: lmsMaterials.fileUrl,
          storageProvider: lmsMaterials.storageProvider,
        })
        .from(lmsMaterials)
        .all(),
      db
        .select({
          lampiranUrl: lmsAssignments.lampiranUrl,
          lampiranStorageProvider: lmsAssignments.lampiranStorageProvider,
        })
        .from(lmsAssignments)
        .all(),
      db
        .select({
          fileUrl: lmsSubmissions.fileUrl,
          storageProvider: lmsSubmissions.storageProvider,
        })
        .from(lmsSubmissions)
        .all(),
      db
        .select({
          gambarSampul: madingPosts.gambarSampul,
          gambarStorageProvider: madingPosts.gambarStorageProvider,
          gambarPosterDetail: madingPosts.gambarPosterDetail,
          gambarPosterDetailStorageProvider:
            madingPosts.gambarPosterDetailStorageProvider,
        })
        .from(madingPosts)
        .all(),
    ]);

    await db.transaction(async (tx) => {
      // Delete in order to avoid FK / orphan issues (most dependent first)
      await tx.delete(teacherEvaluationResponses);
      await tx.delete(teacherEvaluationReceipts);
      await tx.delete(teacherEvaluationPeriods);
      await tx.delete(madingPosts);
      await tx.delete(lmsSubmissions);
      await tx.delete(lmsAssignments);
      await tx.delete(lmsMaterials);
      await tx.delete(libraryLoans);
      await tx.delete(libraryBooks);
      await tx.delete(extracurricularEnrollments);
      await tx.delete(extracurriculars);
      await tx.delete(spkResults);
      await tx.delete(spkPublishStatus);
      await tx.delete(leaderboardArchives);
      await tx.delete(spkGradingCategories);
      await tx.delete(spkScores);
      await tx.delete(attendance);
      await tx.delete(warningLetters);
      await tx.delete(studentStatementLetters);
      await tx.delete(studentViolations);
      await tx.delete(dispensationLetters);
      await tx.delete(homeVisitLetters);
      await tx.delete(studentMonitoringLogs);
      await tx.delete(counselingSessions);
      await tx.delete(studentReportNotes);
      await tx.delete(curriculumTargets);
      await tx.delete(whatsappLogs);
      await tx.delete(parentAcknowledgements);
      await tx.delete(students);
      await tx.delete(teachers);
      await tx.delete(subjects);
      await tx.delete(classes);

      // Clean up all non-management/non-service operational accounts (Siswa + seluruh kategori Guru)
      const operationalRoles = [
        "SISWA",
        "GURU",
        "WALI_KELAS",
        "GURU_BK",
        "GURU_PIKET",
        "PEMBINA_EKSKUL",
      ];
      const operationalUsers = await tx
        .select({ id: user.id })
        .from(user)
        .where(inArray(user.appRole, operationalRoles));
      const operationalIds = operationalUsers.map((u) => u.id);

      await tx.delete(userRoles);

      if (operationalIds.length > 0) {
        await tx
          .delete(sessionTable)
          .where(inArray(sessionTable.userId, operationalIds));
        await tx
          .delete(account)
          .where(inArray(account.userId, operationalIds));
        await tx.delete(user).where(inArray(user.id, operationalIds));
      }
    });

    const privateFilesToDelete: Array<{
      url: string | null;
      provider: "EXTERNAL" | "BLOB_PRIVATE" | "LOCAL" | null;
    }> = [
      ...uploadedEbooks.map((b) => ({
        url: b.ebookUrl,
        provider: b.ebookStorageProvider as
          | "EXTERNAL"
          | "BLOB_PRIVATE"
          | "LOCAL"
          | null,
      })),
      ...uploadedLmsMaterials.map((m) => ({
        url: m.fileUrl,
        provider: m.storageProvider as
          | "EXTERNAL"
          | "BLOB_PRIVATE"
          | "LOCAL"
          | null,
      })),
      ...uploadedLmsAssignments.map((a) => ({
        url: a.lampiranUrl,
        provider: a.lampiranStorageProvider as
          | "EXTERNAL"
          | "BLOB_PRIVATE"
          | "LOCAL"
          | null,
      })),
      ...uploadedLmsSubmissions.map((s) => ({
        url: s.fileUrl,
        provider: s.storageProvider as
          | "EXTERNAL"
          | "BLOB_PRIVATE"
          | "LOCAL"
          | null,
      })),
      ...uploadedMadingCovers.flatMap((m) => [
        {
          url: m.gambarSampul,
          provider: m.gambarStorageProvider as
            | "EXTERNAL"
            | "BLOB_PRIVATE"
            | "LOCAL"
            | null,
        },
        {
          url: m.gambarPosterDetail,
          provider: m.gambarPosterDetailStorageProvider as
            | "EXTERNAL"
            | "BLOB_PRIVATE"
            | "LOCAL"
            | null,
        },
      ]),
    ];

    await Promise.all(
      privateFilesToDelete
        .filter((f) => Boolean(f.url) && f.provider !== "EXTERNAL")
        .map((f) => removePrivateFileIfExists(f.url, f.provider))
    );

    await logActivity({
      userId: authCtx.session.user.id,
      userName: authCtx.session.user.name || "Superadmin",
      userRole: authCtx.primaryRole.toLowerCase(),
      action: "DELETE",
      module: "SISTEM",
      targetId: "system_reset",
      targetName: "Reset Data Operasional",
      description:
        "Melakukan reset seluruh data operasional sekolah (Siswa, Guru, Kelas, Mapel, Absensi, Nilai, E-Rapor, SPK, Buku Poin, Konseling BK, Ekstrakurikuler, Perpustakaan Digital, LMS, Mading Sekolah, dan Evaluasi Guru)",
      ipAddress: getRequestIp(authCtx.reqHeaders),
    });

    return NextResponse.json({
      success: true,
      message:
        "Seluruh data operasional berhasil dihapus. Konfigurasi SPK dan akun manajemen tetap dipertahankan.",
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Gagal mereset data";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
