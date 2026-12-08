import { NextRequest, NextResponse } from "next/server";
import { getRequestAuth } from "@/lib/rbac-server";
import { listLibraryBorrowers } from "@/lib/library-server";

export async function GET(request: NextRequest) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canManageLibrary) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const borrowers = await listLibraryBorrowers(
      searchParams.get("search") || undefined
    );
    return NextResponse.json({ borrowers });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Gagal memuat daftar peminjam";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
