import { NextRequest, NextResponse } from "next/server";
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
  if (!authCtx.access.canDownloadLibraryEbook) {
    return NextResponse.json(
      {
        error:
          "Akses berkas langsung hanya diizinkan untuk Superadmin, Admin, Staf Perpustakaan, dan Kepala Sekolah. Gunakan pembaca internal SIMESA.",
      },
      { status: 403 }
    );
  }

  const { pathname } = await params;
  const joined = Array.isArray(pathname) ? pathname.join("/") : "";
  if (!joined.startsWith("library/")) {
    return NextResponse.json(
      { error: "Berkas tidak ditemukan" },
      { status: 404 }
    );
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
    const headers: Record<string, string> = {
      "Content-Type": found.contentType || "application/pdf",
      "Content-Disposition": `inline; filename="${found.fileName}"`,
      "Cache-Control": "private, no-store, max-age=0",
      "X-Content-Type-Options": "nosniff",
    };
    if (found.contentLength && found.contentLength > 0) {
      headers["Content-Length"] = String(found.contentLength);
    }

    return new NextResponse(body, {
      status: 200,
      headers,
    });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Berkas tidak valid";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
