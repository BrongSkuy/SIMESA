import { NextRequest, NextResponse } from "next/server";
import { parseJsonBody, spkArchivePostSchema } from "@/lib/api-validation";
import { db } from "@/db";
import { leaderboardArchives } from "@/db/schema";
import { desc, eq } from "drizzle-orm";
import { getRequestAuth } from "@/lib/rbac-server";

export async function GET() {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canViewSpkConfig) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const rows = await db
      .select()
      .from(leaderboardArchives)
      .orderBy(desc(leaderboardArchives.uploadedAt))
      .all();
    return NextResponse.json(rows);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Gagal memuat arsip";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canPublishSpk) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const parsed = await parseJsonBody(request, spkArchivePostSchema);
    if (!parsed.success) return parsed.response;
    const { namaFile, pathFile, periode } = parsed.data;

    const id = crypto.randomUUID();
    const uploadedAt = new Date().toISOString();

    await db.insert(leaderboardArchives).values({
      id,
      namaFile: String(namaFile),
      pathFile: String(pathFile),
      periode: String(periode || "Semester Aktif"),
      uploadedAt,
    });

    return NextResponse.json({
      id,
      namaFile: String(namaFile),
      pathFile: String(pathFile),
      periode: String(periode || "Semester Aktif"),
      uploadedAt,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Gagal menyimpan arsip";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canPublishSpk) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "ID arsip wajib disertakan" }, { status: 400 });
  }

  try {
    await db.delete(leaderboardArchives).where(eq(leaderboardArchives.id, id));
    return NextResponse.json({ message: "Arsip berhasil dihapus" });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Gagal menghapus arsip";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

