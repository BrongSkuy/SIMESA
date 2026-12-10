import { NextRequest, NextResponse } from "next/server";
import { and, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { libraryBooks } from "@/db/schema";
import { ensureLibraryTables } from "@/lib/library-db";
import { getRequestAuth } from "@/lib/rbac-server";
import { readPrivateFile } from "@/lib/file-storage";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ pathname: string[] }> }
) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canViewLibrary) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { pathname } = await params;
  const joined = Array.isArray(pathname) ? pathname.join("/") : "";
  if (!joined.startsWith("library/")) {
    return NextResponse.json(
      { error: "Berkas tidak ditemukan" },
      { status: 404 }
    );
  }

  const canSeeAllStatuses =
    authCtx.access.canManageLibrary || authCtx.access.isExecutiveReadOnly;

  if (!canSeeAllStatuses) {
    await ensureLibraryTables();
    const expectedUrl = `/api/library/files/${joined}`;
    const [activeBook] = await db
      .select({ id: libraryBooks.id })
      .from(libraryBooks)
      .where(
        and(
          eq(libraryBooks.ebookUrl, expectedUrl),
          eq(libraryBooks.status, "Tersedia"),
          ne(libraryBooks.jenisBuku, "Fisik")
        )
      )
      .limit(1);

    if (!activeBook) {
      return NextResponse.json(
        { error: "Berkas E-Book tidak tersedia atau tidak aktif" },
        { status: 404 }
      );
    }
  }

  try {
    const found = await readPrivateFile(joined);
    if (!found) {
      return NextResponse.json(
        { error: "Berkas E-Book tidak ditemukan" },
        { status: 404 }
      );
    }

    const body: BodyInit = found.stream;

    return new NextResponse(body, {
      status: 200,
      headers: {
        "Content-Type": found.contentType || "application/pdf",
        "Content-Disposition": `inline; filename="${found.fileName}"`,
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Berkas tidak valid";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
