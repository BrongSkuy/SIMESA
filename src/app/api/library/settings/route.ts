import { NextRequest, NextResponse } from "next/server";
import { getRequestAuth, getRequestIp } from "@/lib/rbac-server";
import { parseJsonBody, librarySettingsUpdateSchema } from "@/lib/api-validation";
import {
  getLibrarySettings,
  updateLibrarySettings,
} from "@/lib/library-server";
import { logActivity } from "@/lib/audit-server";
import { formatRupiah } from "@/lib/library";

export async function GET() {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canViewLibrary) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const settings = await getLibrarySettings();
    return NextResponse.json({ settings });
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Gagal memuat pengaturan perpustakaan";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canManageLibrary) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const parsed = await parseJsonBody(request, librarySettingsUpdateSchema);
  if (!parsed.success) return parsed.response;

  try {
    const actorName = authCtx.session.user.name || "Staf Perpustakaan";
    const settings = await updateLibrarySettings(parsed.data, actorName);

    await logActivity({
      userId: authCtx.userId,
      userName: actorName,
      userRole: authCtx.primaryRole.toLowerCase(),
      action: "UPDATE",
      module: "PERPUSTAKAAN",
      targetId: "default",
      targetName: "Aturan Peminjaman dan Denda",
      description: `Memperbarui aturan perpustakaan: denda ${formatRupiah(settings.dendaPerHari)} per hari, maks ${settings.lamaPinjamMaksHari} hari, maks ${settings.maksBukuPerPeminjam} buku`,
      details: parsed.data,
      ipAddress: getRequestIp(authCtx.reqHeaders),
    });

    return NextResponse.json({ settings });
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Gagal menyimpan pengaturan perpustakaan";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
