import { NextResponse } from "next/server";
import { getRequestAuth } from "@/lib/rbac-server";
import { getLibraryStats } from "@/lib/library-server";

export async function GET() {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canViewLibrary) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const stats = await getLibraryStats(authCtx);
    return NextResponse.json({ stats });
  } catch (error: unknown) {
    const message =
      error instanceof Error
        ? error.message
        : "Gagal memuat statistik perpustakaan";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
