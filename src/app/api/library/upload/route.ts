import { NextRequest, NextResponse } from "next/server";
import { getRequestAuth, getRequestIp } from "@/lib/rbac-server";
import { storePrivateFile, validatePdfUpload } from "@/lib/file-storage";
import { logActivity } from "@/lib/audit-server";

export async function POST(request: NextRequest) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canManageLibrary) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const formData = await request.formData();
    const rawFile = formData.get("file");
    if (!(rawFile instanceof File)) {
      return NextResponse.json(
        { error: "Berkas PDF E-Book wajib dipilih" },
        { status: 400 }
      );
    }

    const { buffer, sanitizedName } = await validatePdfUpload(rawFile);
    const stored = await storePrivateFile({
      module: "library",
      fileName: sanitizedName,
      buffer,
      contentType: "application/pdf",
      apiBasePath: "/api/library/files",
    });

    await logActivity({
      userId: authCtx.userId,
      userName: authCtx.session.user.name || "Staf Perpustakaan",
      userRole: authCtx.primaryRole.toLowerCase(),
      action: "CREATE",
      module: "PERPUSTAKAAN",
      targetId: stored.pathname,
      targetName: stored.fileName,
      description: `Mengunggah berkas E-Book PDF "${stored.fileName}" (${Math.ceil(stored.size / 1024)} KB)`,
      details: {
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
        storageProvider: stored.storageProvider,
        size: stored.size,
      },
      { status: 201 }
    );
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Gagal mengunggah berkas PDF";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
