import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { madingPosts } from "@/db/schema";
import { getRequestAuth, getRequestIp } from "@/lib/rbac-server";
import { parseJsonBody, madingCreateSchema } from "@/lib/api-validation";
import { logActivity } from "@/lib/audit-server";
import { ensureMadingTables } from "@/lib/mading-db";
import {
  isValidCalendarDate,
  resolveInitialMadingState,
  validateDualMadingPosters,
  type MadingStorageProvider,
} from "@/lib/mading";
import {
  ensureUniqueMadingSlug,
  listMadingPostsForUser,
  serializeMadingPost,
  validateMadingCoverOwnership,
  verifyActiveStudentForMading,
} from "@/lib/mading-server";

// GET /api/mading — daftar kiriman mading dan ringkasan KPI sesuai hak akses peran
export async function GET(request: NextRequest) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canViewMading) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const sp = request.nextUrl.searchParams;
    const result = await listMadingPostsForUser(authCtx, {
      scope: sp.get("scope"),
      kategori: sp.get("kategori"),
      search: sp.get("search"),
    });

    return NextResponse.json(result);
  } catch (error: unknown) {
    console.error("[GET /api/mading] Error:", error);
    return NextResponse.json(
      { error: "Gagal memuat papan mading sekolah." },
      { status: 500 }
    );
  }
}

// POST /api/mading — buat pengumuman, agenda, prestasi, atau kirim karya literasi siswa
export async function POST(request: NextRequest) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (
    !authCtx.access.canPublishMading &&
    !authCtx.access.canSubmitMadingLiterasi
  ) {
    return NextResponse.json(
      {
        error:
          "Akses ditolak. Peran Anda hanya memiliki izin membaca papan mading.",
      },
      { status: 403 }
    );
  }

  // Pastikan akun siswa masih berstatus aktif sebelum mengirim karya literasi
  let resolvedAuthorName = authCtx.session.user.name || "Pengguna SIMESA";
  if (!authCtx.access.canPublishMading && authCtx.access.canSubmitMadingLiterasi) {
    const stuCheck = await verifyActiveStudentForMading(authCtx.userId);
    if (!stuCheck.ok) {
      return NextResponse.json(
        { error: stuCheck.error },
        { status: stuCheck.status }
      );
    }
    resolvedAuthorName = `${stuCheck.student.namaLengkap} (${stuCheck.student.kelas})`;
  }

  const parsed = await parseJsonBody(request, madingCreateSchema);
  if (!parsed.success) return parsed.response;
  const body = parsed.data;

  const initialState = resolveInitialMadingState(authCtx.access, {
    kategori: body.kategori,
    status: body.status,
    isPinned: body.isPinned,
  });

  // Validasi tanggal & lokasi untuk Agenda Kegiatan
  let tanggalAgenda: string | null = null;
  let lokasiAgenda: string | null = null;
  if (initialState.kategori === "Agenda Kegiatan") {
    if (!body.tanggalAgenda || !isValidCalendarDate(body.tanggalAgenda)) {
      return NextResponse.json(
        {
          error:
            "Tanggal pelaksanaan wajib diisi dengan tanggal kalender valid untuk kategori Agenda Kegiatan.",
        },
        { status: 400 }
      );
    }
    tanggalAgenda = body.tanggalAgenda.trim();
    lokasiAgenda = body.lokasiAgenda?.trim() || null;
  }

  // Validasi kepemilikan gambar sampul lanskap & poster detail potret privat
  const coverCheck = validateMadingCoverOwnership({
    authCtx,
    rawCoverUrl: body.gambarSampul,
    rawStorageProvider: body.gambarStorageProvider as
      | MadingStorageProvider
      | null
      | undefined,
  });
  if (!coverCheck.ok) {
    return NextResponse.json({ error: coverCheck.error }, { status: 400 });
  }

  const detailPosterCheck = validateMadingCoverOwnership({
    authCtx,
    rawCoverUrl: body.gambarPosterDetail,
    rawStorageProvider: body.gambarPosterDetailStorageProvider as
      | MadingStorageProvider
      | null
      | undefined,
  });
  if (!detailPosterCheck.ok) {
    return NextResponse.json(
      { error: detailPosterCheck.error },
      { status: 400 }
    );
  }

  // Validasi wajib 2 poster (Lanskap + Potret) untuk kiriman non-draf
  const dualPosterCheck = validateDualMadingPosters({
    status: initialState.status,
    gambarSampul: coverCheck.gambarSampul,
    gambarPosterDetail: detailPosterCheck.gambarSampul,
  });
  if (!dualPosterCheck.ok) {
    return NextResponse.json(
      { error: dualPosterCheck.error },
      { status: 400 }
    );
  }

  try {
    await ensureMadingTables();
    const nowIso = new Date().toISOString();
    const publishedAt =
      initialState.status === "Dipublikasikan" ? nowIso : null;

    let inserted = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      const slug = await ensureUniqueMadingSlug(body.judul);
      try {
        const [created] = await db
          .insert(madingPosts)
          .values({
            judul: body.judul,
            slug,
            kategori: initialState.kategori,
            ringkasan: body.ringkasan,
            konten: body.konten,
            gambarSampul: coverCheck.gambarSampul,
            gambarStorageProvider: coverCheck.gambarStorageProvider,
            gambarPosterDetail: detailPosterCheck.gambarSampul,
            gambarPosterDetailStorageProvider:
              detailPosterCheck.gambarStorageProvider,
            tanggalAgenda,
            lokasiAgenda,
            authorUserId: authCtx.userId,
            authorName: resolvedAuthorName,
            authorRole: authCtx.primaryRole,
            isPinned: initialState.isPinned,
            status: initialState.status,
            publishedAt,
            createdAt: nowIso,
            updatedAt: nowIso,
          })
          .returning();
        inserted = created;
        break;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "";
        if (attempt < 2 && msg.toLowerCase().includes("unique")) {
          continue;
        }
        throw err;
      }
    }

    if (!inserted) {
      return NextResponse.json(
        { error: "Gagal menyimpan kiriman mading." },
        { status: 500 }
      );
    }

    await logActivity({
      userId: authCtx.userId,
      userName: authCtx.session.user.name || resolvedAuthorName,
      userRole: authCtx.primaryRole.toLowerCase(),
      action: "CREATE",
      module: "MADING",
      targetId: inserted.id,
      targetName: inserted.judul,
      description:
        initialState.status === "Menunggu Moderasi"
          ? `Mengirim karya literasi siswa "${inserted.judul}" untuk ditinjau moderator`
          : initialState.status === "Draf"
            ? `Menyimpan draf informasi mading "${inserted.judul}" (${inserted.kategori})`
            : `Memublikasikan informasi mading "${inserted.judul}" (${inserted.kategori})`,
      details: {
        kategori: inserted.kategori,
        status: inserted.status,
        isPinned: inserted.isPinned,
      },
      ipAddress: getRequestIp(authCtx.reqHeaders),
    });

    return NextResponse.json(
      { post: serializeMadingPost(authCtx, inserted) },
      { status: 201 }
    );
  } catch (error: unknown) {
    console.error("[POST /api/mading] Error:", error);
    return NextResponse.json(
      { error: "Gagal menyimpan kiriman mading sekolah." },
      { status: 500 }
    );
  }
}
