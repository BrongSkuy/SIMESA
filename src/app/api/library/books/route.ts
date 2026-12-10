import { NextRequest, NextResponse } from "next/server";
import { getRequestAuth, getRequestIp } from "@/lib/rbac-server";
import { parseJsonBody, libraryBookCreateSchema } from "@/lib/api-validation";
import {
  LibraryServiceError,
  createLibraryBook,
  listLibraryBooks,
} from "@/lib/library-server";
import { logActivity } from "@/lib/audit-server";

export async function GET(request: NextRequest) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canViewLibrary) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const canSeeAllStatuses =
      authCtx.access.canManageLibrary || authCtx.access.isExecutiveReadOnly;

    const books = await listLibraryBooks({
      search: searchParams.get("search") || undefined,
      kategori: searchParams.get("kategori") || undefined,
      jenisBuku: searchParams.get("jenisBuku") || undefined,
      status: canSeeAllStatuses
        ? searchParams.get("status") || undefined
        : "Tersedia",
      kodeBuku: searchParams.get("kodeBuku") || undefined,
    });

    const sanitizedBooks = canSeeAllStatuses
      ? books
      : books.map((b) => ({
          ...b,
          ebookUrl: null,
          ebookStorageProvider: null,
          ebookFileName: null,
          activeLoanCount: undefined,
        }));

    return NextResponse.json({ books: sanitizedBooks });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Gagal memuat katalog buku";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canManageLibrary) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const parsed = await parseJsonBody(request, libraryBookCreateSchema);
  if (!parsed.success) return parsed.response;

  try {
    const created = await createLibraryBook(parsed.data);

    await logActivity({
      userId: authCtx.userId,
      userName: authCtx.session.user.name || "Staf Perpustakaan",
      userRole: authCtx.primaryRole.toLowerCase(),
      action: "CREATE",
      module: "PERPUSTAKAAN",
      targetId: created.id,
      targetName: `${created.kodeBuku} · ${created.judul}`,
      description: `Menambahkan koleksi buku "${created.judul}" (${created.kodeBuku}) sebanyak ${created.stokTotal} eksemplar`,
      details: {
        kodeBuku: created.kodeBuku,
        kategori: created.kategori,
        jenisBuku: created.jenisBuku,
        stokTotal: created.stokTotal,
      },
      ipAddress: getRequestIp(authCtx.reqHeaders),
    });

    return NextResponse.json({ book: created }, { status: 201 });
  } catch (error: unknown) {
    if (error instanceof LibraryServiceError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status }
      );
    }
    const message =
      error instanceof Error ? error.message : "Gagal menambahkan buku";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
