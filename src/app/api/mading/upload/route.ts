import { NextRequest, NextResponse } from "next/server";
import { getRequestAuth, getRequestIp } from "@/lib/rbac-server";
import {
  storePrivateFile,
  validateMadingImageUpload,
} from "@/lib/file-storage";
import { logActivity } from "@/lib/audit-server";
import { ensureMadingTables } from "@/lib/mading-db";
import { sanitizeMadingUserSegment } from "@/lib/mading";
import { verifyActiveStudentForMading } from "@/lib/mading-server";

// POST /api/mading/upload — unggah gambar sampul privat Mading (JPG, PNG, WebP maks 2 MB)
export async function POST(request: NextRequest) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (
    !authCtx.access.canPublishMading &&
    !authCtx.access.canSubmitMadingLiterasi
  ) {
    return NextResponse.json(
      {
        error:
          "Akses ditolak. Peran Anda tidak diizinkan mengunggah gambar sampul mading.",
      },
      { status: 403 }
    );
  }

  if (
    !authCtx.access.canPublishMading &&
    authCtx.access.canSubmitMadingLiterasi
  ) {
    const stuCheck = await verifyActiveStudentForMading(authCtx.userId);
    if (!stuCheck.ok) {
      return NextResponse.json(
        { error: stuCheck.error },
        { status: stuCheck.status }
      );
    }
  }

  try {
    await ensureMadingTables();
    const formData = await request.formData();
    const rawFile = formData.get("file");

    if (!(rawFile instanceof File)) {
      return NextResponse.json(
        { error: "Berkas gambar sampul wajib dipilih terlebih dahulu." },
        { status: 400 }
      );
    }

    const { buffer, sanitizedName, contentType } =
      await validateMadingImageUpload(rawFile);

    const ownerSegment = sanitizeMadingUserSegment(authCtx.userId);
    const stored = await storePrivateFile({
      module: "mading",
      subFolder: ownerSegment,
      fileName: sanitizedName,
      buffer,
      contentType,
      apiBasePath: "/api/mading/files",
    });

    await logActivity({
      userId: authCtx.userId,
      userName: authCtx.session.user.name || "Pengguna",
      userRole: authCtx.primaryRole.toLowerCase(),
      action: "CREATE",
      module: "MADING",
      targetId: stored.pathname,
      targetName: stored.fileName,
      description: `Mengunggah gambar sampul mading "${stored.fileName}" (${Math.ceil(stored.size / 1024)} KB)`,
      details: {
        pathname: stored.pathname,
        storageProvider: stored.storageProvider,
        size: stored.size,
      },
      ipAddress: getRequestIp(authCtx.reqHeaders),
    });

    return NextResponse.json(
      {
        gambarSampul: stored.url,
        fileName: stored.fileName,
        fileSize: stored.size,
        gambarStorageProvider: stored.storageProvider,
      },
      { status: 201 }
    );
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Gagal mengunggah gambar sampul mading";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
