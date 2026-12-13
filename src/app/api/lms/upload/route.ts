import { NextRequest, NextResponse } from "next/server";
import { getRequestAuth, getRequestIp } from "@/lib/rbac-server";
import { storePrivateFile, validateLmsUpload } from "@/lib/file-storage";
import { logActivity } from "@/lib/audit-server";
import { ensureLmsTables } from "@/lib/lms-db";
import {
  getStudentProfileForLms,
  getTeacherLmsScope,
} from "@/lib/lms-server";
import { sanitizeUserStorageSegment } from "@/lib/lms";

// POST /api/lms/upload — unggah berkas privat LMS (materi, lampiran tugas, atau jawaban siswa)
export async function POST(request: NextRequest) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canManageLms && !authCtx.access.canSubmitLms) {
    return NextResponse.json(
      { error: "Akses ditolak. Peran Anda tidak diizinkan mengunggah berkas LMS." },
      { status: 403 }
    );
  }

  try {
    await ensureLmsTables();
    const formData = await request.formData();
    const purpose = String(formData.get("purpose") || "material").trim();
    const rawFile = formData.get("file");

    if (purpose === "submission") {
      if (!authCtx.access.canSubmitLms) {
        return NextResponse.json(
          { error: "Hanya akun siswa aktif yang dapat mengunggah berkas jawaban tugas." },
          { status: 403 }
        );
      }
      const stu = await getStudentProfileForLms(authCtx.userId, true);
      if (!stu.ok) {
        return NextResponse.json({ error: stu.error }, { status: stu.status });
      }
    } else if (purpose === "material" || purpose === "assignment") {
      if (!authCtx.access.canManageLms) {
        return NextResponse.json(
          { error: "Hanya Admin atau Guru pengampu yang dapat mengunggah berkas materi atau tugas." },
          { status: 403 }
        );
      }
      if (!authCtx.access.isAdmin) {
        const { scope } = await getTeacherLmsScope(authCtx.userId);
        if (scope.length === 0) {
          return NextResponse.json(
            { error: "Anda belum memiliki penugasan mata pelajaran untuk mengunggah berkas LMS." },
            { status: 403 }
          );
        }
      }
    } else {
      return NextResponse.json(
        { error: "Tujuan unggahan berkas LMS tidak valid." },
        { status: 400 }
      );
    }

    if (!(rawFile instanceof File)) {
      return NextResponse.json(
        { error: "Berkas lampiran wajib dipilih terlebih dahulu." },
        { status: 400 }
      );
    }

    const { buffer, sanitizedName, contentType } = await validateLmsUpload(rawFile);
    const ownerSegment = sanitizeUserStorageSegment(authCtx.userId);
    const stored = await storePrivateFile({
      module: "lms",
      subFolder: ownerSegment,
      fileName: sanitizedName,
      buffer,
      contentType,
      apiBasePath: "/api/lms/files",
    });

    const purposeLabel =
      purpose === "submission"
        ? "jawaban tugas"
        : purpose === "assignment"
          ? "lampiran tugas"
          : "materi ajar";

    await logActivity({
      userId: authCtx.userId,
      userName: authCtx.session.user.name || "Pengguna",
      userRole: authCtx.primaryRole.toLowerCase(),
      action: "CREATE",
      module: "LMS",
      targetId: stored.pathname,
      targetName: stored.fileName,
      description: `Mengunggah berkas ${purposeLabel} LMS "${stored.fileName}" (${Math.ceil(stored.size / 1024)} KB)`,
      details: {
        purpose,
        pathname: stored.pathname,
        storageProvider: stored.storageProvider,
        size: stored.size,
      },
      ipAddress: getRequestIp(authCtx.reqHeaders),
    });

    return NextResponse.json(
      {
        fileUrl: stored.url,
        fileName: stored.fileName,
        fileSize: stored.size,
        storageProvider: stored.storageProvider,
      },
      { status: 201 }
    );
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Gagal mengunggah berkas LMS";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
