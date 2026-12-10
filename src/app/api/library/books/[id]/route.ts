import { NextRequest, NextResponse } from "next/server";
import { getRequestAuth, getRequestIp } from "@/lib/rbac-server";
import { parseJsonBody, libraryBookUpdateSchema } from "@/lib/api-validation";
import {
  LibraryServiceError,
  deleteLibraryBook,
  getLibraryBookById,
  updateLibraryBook,
} from "@/lib/library-server";
import { logActivity } from "@/lib/audit-server";
import { removePrivateFileIfExists } from "@/lib/file-storage";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canViewLibrary) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;
  try {
    const canSeeAllStatuses =
      authCtx.access.canManageLibrary || authCtx.access.isExecutiveReadOnly;
    const book = await getLibraryBookById(id);
    if (!book || (!canSeeAllStatuses && book.status !== "Tersedia")) {
      return NextResponse.json(
        { error: "Buku tidak ditemukan" },
        { status: 404 }
      );
    }
    return NextResponse.json({
      book: canSeeAllStatuses
        ? book
        : {
            ...book,
            ebookUrl: null,
            ebookStorageProvider: null,
            ebookFileName: null,
            activeLoanCount: undefined,
          },
    });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Gagal memuat detail buku";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canManageLibrary) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;
  const parsed = await parseJsonBody(request, libraryBookUpdateSchema);
  if (!parsed.success) return parsed.response;

  try {
    const existing = await getLibraryBookById(id);
    const updated = await updateLibraryBook(id, parsed.data);

    if (
      existing?.ebookUrl &&
      existing.ebookStorageProvider !== "EXTERNAL" &&
      existing.ebookUrl !== updated.ebookUrl
    ) {
      await removePrivateFileIfExists(
        existing.ebookUrl,
        existing.ebookStorageProvider
      );
    }

    await logActivity({
      userId: authCtx.userId,
      userName: authCtx.session.user.name || "Staf Perpustakaan",
      userRole: authCtx.primaryRole.toLowerCase(),
      action: "UPDATE",
      module: "PERPUSTAKAAN",
      targetId: updated.id,
      targetName: `${updated.kodeBuku} · ${updated.judul}`,
      description: `Memperbarui data buku "${updated.judul}" (${updated.kodeBuku}), stok tersedia ${updated.stokTersedia} dari ${updated.stokTotal}`,
      details: {
        kodeBuku: updated.kodeBuku,
        stokTotal: updated.stokTotal,
        stokTersedia: updated.stokTersedia,
        status: updated.status,
      },
      ipAddress: getRequestIp(authCtx.reqHeaders),
    });

    return NextResponse.json({ book: updated });
  } catch (error: unknown) {
    if (error instanceof LibraryServiceError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status }
      );
    }
    const message =
      error instanceof Error ? error.message : "Gagal memperbarui buku";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canManageLibrary) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;
  try {
    const deleted = await deleteLibraryBook(id);
    if (deleted.ebookUrl && deleted.ebookStorageProvider !== "EXTERNAL") {
      await removePrivateFileIfExists(
        deleted.ebookUrl,
        deleted.ebookStorageProvider
      );
    }

    await logActivity({
      userId: authCtx.userId,
      userName: authCtx.session.user.name || "Staf Perpustakaan",
      userRole: authCtx.primaryRole.toLowerCase(),
      action: "DELETE",
      module: "PERPUSTAKAAN",
      targetId: deleted.id,
      targetName: `${deleted.kodeBuku} · ${deleted.judul}`,
      description: `Menghapus koleksi buku "${deleted.judul}" (${deleted.kodeBuku}) dari katalog perpustakaan`,
      details: { kodeBuku: deleted.kodeBuku, judul: deleted.judul },
      ipAddress: getRequestIp(authCtx.reqHeaders),
    });

    return NextResponse.json({ success: true, deleted });
  } catch (error: unknown) {
    if (error instanceof LibraryServiceError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status }
      );
    }
    const message =
      error instanceof Error ? error.message : "Gagal menghapus buku";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
