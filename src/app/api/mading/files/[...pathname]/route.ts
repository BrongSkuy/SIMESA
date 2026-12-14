import { NextRequest, NextResponse } from "next/server";
import { getRequestAuth } from "@/lib/rbac-server";
import {
  assertSafeRelativePathname,
  isMadingImageMime,
  readPrivateFile,
} from "@/lib/file-storage";
import { ensureMadingTables } from "@/lib/mading-db";
import { authorizeMadingFileAccess } from "@/lib/mading-server";

// GET /api/mading/files/[...pathname] — sajikan gambar sampul privat Mading secara aman
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ pathname: string[] }> }
) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { pathname } = await params;
  const joined = Array.isArray(pathname) ? pathname.join("/") : "";

  let safePathname: string;
  try {
    safePathname = assertSafeRelativePathname(joined);
  } catch {
    return NextResponse.json(
      { error: "Jalur gambar sampul tidak valid" },
      { status: 400 }
    );
  }

  if (!safePathname.startsWith("mading/")) {
    return NextResponse.json(
      { error: "Gambar sampul tidak ditemukan" },
      { status: 404 }
    );
  }

  try {
    await ensureMadingTables();
    const authCheck = await authorizeMadingFileAccess(authCtx, safePathname);
    if (!authCheck.allowed) {
      return NextResponse.json(
        { error: authCheck.error || "Forbidden" },
        { status: 403 }
      );
    }

    const found = await readPrivateFile(safePathname);
    if (!found) {
      return NextResponse.json(
        { error: "Gambar sampul tidak ditemukan" },
        { status: 404 }
      );
    }

    const isInlineImg = isMadingImageMime(found.contentType);
    const headers: Record<string, string> = {
      "Content-Type": found.contentType || "application/octet-stream",
      "Content-Disposition": `${isInlineImg ? "inline" : "attachment"}; filename="${found.fileName}"`,
      "Cache-Control": "private, no-store, max-age=0",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": isInlineImg
        ? "default-src 'none'; img-src 'self'; script-src 'none'; style-src 'none'; frame-ancestors 'self'"
        : "default-src 'none'; sandbox",
    };
    if (found.contentLength && found.contentLength > 0) {
      headers["Content-Length"] = String(found.contentLength);
    }

    return new NextResponse(found.stream, {
      status: 200,
      headers,
    });
  } catch (error: unknown) {
    console.error("[GET /api/mading/files] Error:", error);
    return NextResponse.json(
      { error: "Gagal memuat gambar sampul mading." },
      { status: 500 }
    );
  }
}
