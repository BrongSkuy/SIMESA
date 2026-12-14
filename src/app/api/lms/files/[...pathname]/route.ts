import { NextRequest, NextResponse } from "next/server";
import { getRequestAuth } from "@/lib/rbac-server";
import {
  assertSafeRelativePathname,
  isInlinePreviewableMime,
  readPrivateFile,
} from "@/lib/file-storage";
import { ensureLmsTables } from "@/lib/lms-db";
import { authorizeLmsPrivateFileAccess } from "@/lib/lms-server";

// GET /api/lms/files/[...pathname] — unduh/pratinjau aman berkas privat LMS
export async function GET(
  request: NextRequest,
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
      { error: "Jalur berkas tidak valid" },
      { status: 400 }
    );
  }

  if (!safePathname.startsWith("lms/")) {
    return NextResponse.json(
      { error: "Berkas tidak ditemukan" },
      { status: 404 }
    );
  }

  try {
    await ensureLmsTables();
    const authCheck = await authorizeLmsPrivateFileAccess(authCtx, safePathname);
    if (!authCheck.allowed) {
      return NextResponse.json(
        { error: authCheck.error || "Forbidden" },
        { status: 403 }
      );
    }

    const found = await readPrivateFile(safePathname);
    if (!found) {
      return NextResponse.json(
        { error: "Berkas lampiran LMS tidak ditemukan" },
        { status: 404 }
      );
    }

    const wantInline = request.nextUrl.searchParams.get("inline") === "1";
    const disposition =
      wantInline && isInlinePreviewableMime(found.contentType)
        ? "inline"
        : "attachment";

    const headers: Record<string, string> = {
      "Content-Type": found.contentType || "application/octet-stream",
      "Content-Disposition": `${disposition}; filename="${found.fileName}"`,
      "Cache-Control": "private, no-store, max-age=0",
      "X-Content-Type-Options": "nosniff",
      // Catatan: CSP `sandbox` memblokir Chrome/Edge PDF viewer saat pratinjau inline (?inline=1).
      // Karena MIME inline dibatasi ketat hanya untuk PDF/JPG/PNG tervalidasi, gunakan
      // `frame-ancestors 'self'` saat inline dan pertahankan `default-src 'none'; sandbox` saat unduh.
      "Content-Security-Policy":
        disposition === "inline"
          ? "frame-ancestors 'self'"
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
    const message =
      error instanceof Error ? error.message : "Gagal memuat berkas LMS";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
