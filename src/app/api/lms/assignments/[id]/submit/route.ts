import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { lmsAssignments, lmsSubmissions } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { getRequestAuth, getRequestIp } from "@/lib/rbac-server";
import {
  lmsSubmissionUpsertSchema,
  parseJsonBody,
} from "@/lib/api-validation";
import { logActivity } from "@/lib/audit-server";
import { ensureLmsTables } from "@/lib/lms-db";
import {
  assertLmsFileOwnership,
  cleanupLmsFileIfUnreferenced,
  getStudentProfileForLms,
  resolvePrivateStorageProviderServer,
} from "@/lib/lms-server";
import {
  evaluateSubmissionDeadline,
  validateSafeExternalUrl,
  type LmsStorageProvider,
} from "@/lib/lms";

// POST /api/lms/assignments/[id]/submit — pengumpulan atau pembaruan jawaban oleh siswa
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canSubmitLms) {
    return NextResponse.json(
      { error: "Hanya akun siswa yang dapat mengumpulkan jawaban tugas." },
      { status: 403 }
    );
  }

  const { id: assignmentId } = await params;
  const parsed = await parseJsonBody(request, lmsSubmissionUpsertSchema);
  if (!parsed.success) return parsed.response;
  const body = parsed.data;

  try {
    await ensureLmsTables();

    // Audit Rule 7: Tolak siswa berstatus nonaktif
    const stuRes = await getStudentProfileForLms(authCtx.userId, true);
    if (!stuRes.ok) {
      return NextResponse.json(
        { error: stuRes.error },
        { status: stuRes.status }
      );
    }
    const student = stuRes.student;

    let sanitizedLink: string | null = null;
    if (body.tautanJawaban) {
      sanitizedLink = validateSafeExternalUrl(body.tautanJawaban);
      if (!sanitizedLink) {
        return NextResponse.json(
          {
            error:
              "Tautan jawaban harus diawali dengan https:// atau http:// yang valid.",
          },
          { status: 400 }
        );
      }
    }

    if (!body.fileUrl && !sanitizedLink && !body.catatanSiswa) {
      return NextResponse.json(
        {
          error:
            "Lengkapi minimal salah satu: unggah berkas jawaban, tautan jawaban, atau catatan pengerjaan.",
        },
        { status: 400 }
      );
    }

    const txOutcome = await db.transaction(async (tx) => {
      const [assignment] = await tx
        .select()
        .from(lmsAssignments)
        .where(eq(lmsAssignments.id, assignmentId))
        .limit(1);

      if (!assignment) {
        return { kind: "error" as const, status: 404, error: "Tugas tidak ditemukan." };
      }

      if (assignment.kelas !== student.kelas) {
        return {
          kind: "error" as const,
          status: 403,
          error: "Akses ditolak: Tugas ini bukan untuk kelas Anda.",
        };
      }

      if (assignment.status !== "Aktif") {
        return {
          kind: "error" as const,
          status: 403,
          error:
            assignment.status === "Ditutup"
              ? "Pengumpulan tugas ini sudah ditutup oleh guru."
              : "Tugas ini belum dipublikasikan.",
        };
      }

      // Evaluasi tenggat waktu berbasis jam server WIB
      const deadlineCheck = evaluateSubmissionDeadline({
        batasWaktu: assignment.batasWaktu,
        izinkanTerlambat: assignment.izinkanTerlambat,
        status: assignment.status,
      });

      if (!deadlineCheck.canSubmit) {
        return {
          kind: "error" as const,
          status: 403,
          error:
            "Batas waktu pengumpulan tugas telah berakhir dan pengumpulan terlambat tidak diizinkan.",
        };
      }

      const [existingSub] = await tx
        .select()
        .from(lmsSubmissions)
        .where(
          and(
            eq(lmsSubmissions.assignmentId, assignmentId),
            eq(lmsSubmissions.studentId, student.id)
          )
        )
        .limit(1);

      if (existingSub && existingSub.status === "Dinilai") {
        return {
          kind: "error" as const,
          status: 409,
          error:
            "Jawaban tugas sudah dinilai oleh guru sehingga tidak dapat diubah kembali.",
        };
      }

      // Audit Rule 1: Validasi kepemilikan berkas jawaban
      let finalFileUrl: string | null = null;
      let finalFileName: string | null = null;
      let finalFileSize: number | null = null;
      let finalStorageProvider: LmsStorageProvider | null = null;

      if (body.fileUrl) {
        const ownerCheck = assertLmsFileOwnership({
          userId: authCtx.userId,
          fileUrl: body.fileUrl,
          existingAllowedUrl: existingSub?.fileUrl,
          isAdmin: false,
        });
        if (!ownerCheck.ok) {
          return {
            kind: "error" as const,
            status: 403,
            error: ownerCheck.error,
          };
        }
        if (!ownerCheck.pathname) {
          return {
            kind: "error" as const,
            status: 400,
            error: "Unggah berkas jawaban melalui tombol unggah LMS yang tersedia.",
          };
        }
        finalFileUrl = body.fileUrl;
        finalFileName =
          body.fileName || existingSub?.fileName || "jawaban-tugas";
        finalFileSize = body.fileSize ?? existingSub?.fileSize ?? null;
        finalStorageProvider = resolvePrivateStorageProviderServer(
          body.fileUrl === existingSub?.fileUrl
            ? (existingSub?.storageProvider as LmsStorageProvider | null)
            : null
        );
      }

      const nowIso = new Date().toISOString();
      const nextStatus: "Dikumpulkan" | "Terlambat" = deadlineCheck.isLate
        ? "Terlambat"
        : "Dikumpulkan";

      if (existingSub) {
        const [updated] = await tx
          .update(lmsSubmissions)
          .set({
            catatanSiswa: body.catatanSiswa ?? null,
            fileUrl: finalFileUrl,
            fileName: finalFileName,
            fileSize: finalFileSize,
            storageProvider: finalStorageProvider,
            tautanJawaban: sanitizedLink,
            submittedAt: nowIso,
            isLate: deadlineCheck.isLate,
            status: nextStatus,
            updatedAt: nowIso,
          })
          .where(eq(lmsSubmissions.id, existingSub.id))
          .returning();

        return {
          kind: "ok" as const,
          isUpdate: true,
          assignment,
          submission: updated,
          oldFileUrl: existingSub.fileUrl,
          oldStorageProvider:
            existingSub.storageProvider as LmsStorageProvider | null,
        };
      }

      const [created] = await tx
        .insert(lmsSubmissions)
        .values({
          assignmentId,
          studentId: student.id,
          catatanSiswa: body.catatanSiswa ?? null,
          fileUrl: finalFileUrl,
          fileName: finalFileName,
          fileSize: finalFileSize,
          storageProvider: finalStorageProvider,
          tautanJawaban: sanitizedLink,
          submittedAt: nowIso,
          isLate: deadlineCheck.isLate,
          status: nextStatus,
          updatedAt: nowIso,
        })
        .returning();

      return {
        kind: "ok" as const,
        isUpdate: false,
        assignment,
        submission: created,
        oldFileUrl: null,
        oldStorageProvider: null,
      };
    });

    if (txOutcome.kind === "error") {
      return NextResponse.json(
        { error: txOutcome.error },
        { status: txOutcome.status }
      );
    }

    // Bersihkan file jawaban lama jika siswa mengganti atau menghapus berkasnya
    if (
      txOutcome.oldFileUrl &&
      txOutcome.oldFileUrl !== txOutcome.submission.fileUrl
    ) {
      await cleanupLmsFileIfUnreferenced(
        txOutcome.oldFileUrl,
        txOutcome.oldStorageProvider
      );
    }

    await logActivity({
      userId: authCtx.userId,
      userName: student.namaLengkap,
      userRole: "siswa",
      action: txOutcome.isUpdate ? "UPDATE" : "CREATE",
      module: "LMS",
      targetId: txOutcome.submission.id,
      targetName: txOutcome.assignment.judul,
      description: `${txOutcome.isUpdate ? "Memperbarui" : "Mengumpulkan"} jawaban tugas LMS "${txOutcome.assignment.judul}" (${txOutcome.submission.status})`,
      details: {
        assignmentId,
        studentId: student.id,
        kelas: student.kelas,
        isLate: txOutcome.submission.isLate,
      },
      ipAddress: getRequestIp(authCtx.reqHeaders),
    });

    return NextResponse.json(txOutcome.submission, {
      status: txOutcome.isUpdate ? 200 : 201,
    });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Gagal mengumpulkan tugas LMS";
    if (message.toLowerCase().includes("unique constraint")) {
      return NextResponse.json(
        {
          error:
            "Pengumpulan sedang diproses. Muat ulang halaman lalu coba kembali bila diperlukan.",
        },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
