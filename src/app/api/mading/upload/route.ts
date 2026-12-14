import { NextRequest, NextResponse } from "next/server";
import { getRequestAuth, getRequestIp } from "@/lib/rbac-server";
import {
  assertSafeRelativePathname,
  storePrivateFile,
  validateMadingImageUpload,
} from "@/lib/file-storage";
import { logActivity } from "@/lib/audit-server";
import { ensureMadingTables } from "@/lib/mading-db";
import {
  MADING_FILES_API_PREFIX,
  sanitizeMadingUserSegment,
  type MadingStorageProvider,
} from "@/lib/mading";
import {
  cleanupMadingCoverIfUnreferenced,
  verifyActiveStudentForMading,
} from "@/lib/mading-server";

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

  let rawFile: FormDataEntryValue | null;
  try {
    const formData = await request.formData();
    rawFile = formData.get("file");
  } catch {
    return NextResponse.json(
      { error: "Format unggahan berkas tidak valid." },
      { status: 400 }
    );
  }

  if (!(rawFile instanceof File)) {
    return NextResponse.json(
      { error: "Berkas gambar sampul wajib dipilih terlebih dahulu." },
      { status: 400 }
    );
  }

  let validated: Awaited<ReturnType<typeof validateMadingImageUpload>>;
  try {
    validated = await validateMadingImageUpload(rawFile);
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Berkas gambar sampul tidak valid.";
    return NextResponse.json({ error: message }, { status: 400 });
  }

  try {
    await ensureMadingTables();
    const ownerSegment = sanitizeMadingUserSegment(authCtx.userId);
    if (!ownerSegment || ownerSegment === "anon") {
      return NextResponse.json(
        { error: "Identitas pengguna tidak valid untuk mengunggah berkas." },
        { status: 403 }
      );
    }

    const stored = await storePrivateFile({
      module: "mading",
      subFolder: ownerSegment,
      fileName: validated.sanitizedName,
      buffer: validated.buffer,
      contentType: validated.contentType,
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
    console.error("[POST /api/mading/upload] Storage error:", error);
    return NextResponse.json(
      { error: "Gagal menyimpan gambar sampul mading. Silakan coba lagi." },
      { status: 500 }
    );
  }
}

// DELETE /api/mading/upload — bersihkan berkas sampul pratinjau yang belum tersimpan pada kiriman manapun
export async function DELETE(request: NextRequest) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (
    !authCtx.access.canPublishMading &&
    !authCtx.access.canSubmitMadingLiterasi
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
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

  let body: {
    gambarSampul?: unknown;
    gambarStorageProvider?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Payload pembersihan sampul tidak valid." },
      { status: 400 }
    );
  }

  const rawUrl =
    typeof body?.gambarSampul === "string" ? body.gambarSampul.trim() : "";
  if (!rawUrl || !rawUrl.startsWith(MADING_FILES_API_PREFIX)) {
    return NextResponse.json(
      { error: "Jalur gambar sampul tidak valid." },
      { status: 400 }
    );
  }

  let safePathname: string;
  try {
    safePathname = assertSafeRelativePathname(
      rawUrl.slice(MADING_FILES_API_PREFIX.length)
    );
  } catch {
    return NextResponse.json(
      { error: "Jalur gambar sampul tidak valid." },
      { status: 400 }
    );
  }

  const ownerSegment = sanitizeMadingUserSegment(authCtx.userId);
  if (!authCtx.access.isAdmin) {
    if (
      !ownerSegment ||
      ownerSegment === "anon" ||
      !safePathname.startsWith(`mading/${ownerSegment}/`)
    ) {
      return NextResponse.json(
        { error: "Akses ditolak." },
        { status: 403 }
      );
    }
  } else if (!safePathname.startsWith("mading/")) {
    return NextResponse.json(
      { error: "Jalur gambar sampul tidak valid." },
      { status: 400 }
    );
  }

  const provider: MadingStorageProvider | null =
    body.gambarStorageProvider === "BLOB_PRIVATE"
      ? "BLOB_PRIVATE"
      : body.gambarStorageProvider === "LOCAL"
        ? "LOCAL"
        : null;

  try {
    await cleanupMadingCoverIfUnreferenced(
      `${MADING_FILES_API_PREFIX}${safePathname}`,
      provider
    );
    return NextResponse.json({ deleted: true });
  } catch (error: unknown) {
    console.error("[DELETE /api/mading/upload] Error:", error);
    return NextResponse.json(
      { error: "Gagal membersihkan berkas gambar sampul." },
      { status: 500 }
    );
  }
}
