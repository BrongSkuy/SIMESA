import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { madingPosts } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getRequestAuth, getRequestIp } from "@/lib/rbac-server";
import { parseJsonBody, madingPatchSchema } from "@/lib/api-validation";
import { logActivity } from "@/lib/audit-server";
import { ensureMadingTables } from "@/lib/mading-db";
import {
  isValidCalendarDate,
  validateDualMadingPosters,
  type MadingCategory,
  type MadingStatus,
  type MadingStorageProvider,
} from "@/lib/mading";
import {
  canUserViewMadingPost,
  cleanupMadingCoverIfUnreferenced,
  computeMadingPostPermissions,
  ensureUniqueMadingSlug,
  serializeMadingPost,
  validateMadingCoverOwnership,
  verifyActiveStudentForMading,
} from "@/lib/mading-server";

// GET /api/mading/[id] — ambil detail satu kiriman mading
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canViewMading) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;
  try {
    await ensureMadingTables();
    const [post] = await db
      .select()
      .from(madingPosts)
      .where(eq(madingPosts.id, id))
      .limit(1);

    if (!post || !canUserViewMadingPost(authCtx, post)) {
      return NextResponse.json(
        { error: "Informasi mading tidak ditemukan." },
        { status: 404 }
      );
    }

    return NextResponse.json({ post: serializeMadingPost(authCtx, post) });
  } catch (error: unknown) {
    console.error("[GET /api/mading/[id]] Error:", error);
    return NextResponse.json(
      { error: "Gagal memuat detail informasi mading." },
      { status: 500 }
    );
  }
}

// PATCH /api/mading/[id] — edit konten, moderasi (approve/reject), atau sematkan (toggle_pin)
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canViewMading) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;
  const parsed = await parseJsonBody(request, madingPatchSchema);
  if (!parsed.success) return parsed.response;
  const payload = parsed.data;

  try {
    await ensureMadingTables();
    const [existing] = await db
      .select()
      .from(madingPosts)
      .where(eq(madingPosts.id, id))
      .limit(1);

    if (!existing || !canUserViewMadingPost(authCtx, existing)) {
      return NextResponse.json(
        { error: "Informasi mading tidak ditemukan." },
        { status: 404 }
      );
    }

    const { permissions } = computeMadingPostPermissions(authCtx, existing);
    const nowIso = new Date().toISOString();

    // 1. Mode Moderasi (approve / reject karya literasi siswa)
    if (payload.action === "approve" || payload.action === "reject") {
      if (!permissions.canModerate) {
        return NextResponse.json(
          {
            error:
              "Akses ditolak. Hanya karya literasi siswa yang menunggu tinjauan yang dapat dimoderasi.",
          },
          { status: 403 }
        );
      }

      const isApprove = payload.action === "approve";
      const nextStatus: MadingStatus = isApprove
        ? "Dipublikasikan"
        : "Ditolak";

      const [updated] = await db
        .update(madingPosts)
        .set({
          status: nextStatus,
          catatanModerasi: payload.catatanModerasi || null,
          moderatedBy: authCtx.session.user.name || "Moderator",
          moderatedByUserId: authCtx.userId,
          moderatedAt: nowIso,
          publishedAt: isApprove ? existing.publishedAt || nowIso : existing.publishedAt,
          isPinned: isApprove ? existing.isPinned : false,
          updatedAt: nowIso,
        })
        .where(eq(madingPosts.id, id))
        .returning();

      await logActivity({
        userId: authCtx.userId,
        userName: authCtx.session.user.name || "Moderator",
        userRole: authCtx.primaryRole.toLowerCase(),
        action: isApprove ? "APPROVE" : "UPDATE",
        module: "MADING",
        targetId: updated.id,
        targetName: updated.judul,
        description: isApprove
          ? `Menyetujui dan memublikasikan karya literasi "${updated.judul}"`
          : `Mengembalikan karya literasi "${updated.judul}" untuk revisi`,
        details: {
          action: payload.action,
          catatanModerasi: payload.catatanModerasi || null,
          authorName: updated.authorName,
        },
        ipAddress: getRequestIp(authCtx.reqHeaders),
      });

      return NextResponse.json({ post: serializeMadingPost(authCtx, updated) });
    }

    // 2. Mode Sematkan (Pin / Unpin)
    if (payload.action === "toggle_pin") {
      if (!permissions.canPin) {
        return NextResponse.json(
          {
            error:
              "Akses ditolak. Hanya Admin, Superadmin, atau Kepala Sekolah yang dapat menyematkan informasi terbit.",
          },
          { status: 403 }
        );
      }

      const [updated] = await db
        .update(madingPosts)
        .set({
          isPinned: payload.isPinned,
          updatedAt: nowIso,
        })
        .where(eq(madingPosts.id, id))
        .returning();

      await logActivity({
        userId: authCtx.userId,
        userName: authCtx.session.user.name || "Administrator",
        userRole: authCtx.primaryRole.toLowerCase(),
        action: "UPDATE",
        module: "MADING",
        targetId: updated.id,
        targetName: updated.judul,
        description: payload.isPinned
          ? `Menyematkan informasi mading "${updated.judul}" di bagian atas`
          : `Melepas sematan informasi mading "${updated.judul}"`,
        details: { isPinned: payload.isPinned },
        ipAddress: getRequestIp(authCtx.reqHeaders),
      });

      return NextResponse.json({ post: serializeMadingPost(authCtx, updated) });
    }

    // 3. Mode Update Konten
    if (
      payload.action !== undefined &&
      payload.action !== "update"
    ) {
      return NextResponse.json(
        { error: "Aksi pembaruan mading tidak valid." },
        { status: 400 }
      );
    }

    if (!permissions.canEdit) {
      return NextResponse.json(
        { error: "Akses ditolak. Anda tidak memiliki izin menyunting kiriman ini." },
        { status: 403 }
      );
    }

    // Pastikan siswa yang merevisi masih berstatus aktif
    const isStudentRevising =
      !authCtx.access.canPublishMading && authCtx.access.canSubmitMadingLiterasi;
    if (isStudentRevising) {
      const stuCheck = await verifyActiveStudentForMading(authCtx.userId);
      if (!stuCheck.ok) {
        return NextResponse.json(
          { error: stuCheck.error },
          { status: stuCheck.status }
        );
      }
    }

    const nextJudul = payload.judul ?? existing.judul;
    const nextKategori: MadingCategory = isStudentRevising
      ? "Karya Literasi Siswa"
      : ((payload.kategori ?? existing.kategori) as MadingCategory);

    let nextStatus: MadingStatus = existing.status as MadingStatus;
    let nextCatatanModerasi = existing.catatanModerasi;
    let nextModeratedBy = existing.moderatedBy;
    let nextModeratedByUserId = existing.moderatedByUserId;
    let nextModeratedAt = existing.moderatedAt;

    if (isStudentRevising) {
      nextStatus = "Menunggu Moderasi";
      nextCatatanModerasi = null;
    } else if (
      payload.status === "Draf" ||
      payload.status === "Dipublikasikan"
    ) {
      if (existing.authorRole === "SISWA" && payload.status === "Draf") {
        return NextResponse.json(
          {
            error:
              "Karya literasi milik siswa tidak dapat dipindahkan ke status Draf. Gunakan aksi Setujui atau Minta Revisi.",
          },
          { status: 400 }
        );
      }
      nextStatus = payload.status;
      // Jika Admin langsung memublikasikan karya siswa yang menunggu moderasi / ditolak,
      // bersihkan catatan penolakan lama dan catat metadata moderasi.
      if (
        existing.kategori === "Karya Literasi Siswa" &&
        (existing.status === "Menunggu Moderasi" ||
          existing.status === "Ditolak") &&
        nextStatus === "Dipublikasikan"
      ) {
        nextCatatanModerasi = null;
        nextModeratedBy = authCtx.session.user.name || "Administrator";
        nextModeratedByUserId = authCtx.userId;
        nextModeratedAt = nowIso;
      }
    }

    const nextIsPinned =
      authCtx.access.canPinMading && nextStatus === "Dipublikasikan"
        ? payload.isPinned !== undefined
          ? payload.isPinned
          : Boolean(existing.isPinned)
        : false;

    // Validasi tanggal & lokasi agenda
    let nextTanggalAgenda: string | null = null;
    let nextLokasiAgenda: string | null = null;
    if (nextKategori === "Agenda Kegiatan") {
      const candidateDate =
        payload.tanggalAgenda !== undefined
          ? payload.tanggalAgenda
          : existing.tanggalAgenda;
      if (!candidateDate || !isValidCalendarDate(candidateDate)) {
        return NextResponse.json(
          {
            error:
              "Tanggal pelaksanaan wajib diisi dengan tanggal kalender valid untuk kategori Agenda Kegiatan.",
          },
          { status: 400 }
        );
      }
      nextTanggalAgenda = candidateDate.trim();
      nextLokasiAgenda =
        payload.lokasiAgenda !== undefined
          ? payload.lokasiAgenda?.trim() || null
          : existing.lokasiAgenda;
    }

    // Validasi kepemilikan sampul lanskap & poster detail potret jika diubah
    let nextCoverUrl = existing.gambarSampul;
    let nextCoverProvider = existing.gambarStorageProvider as
      | MadingStorageProvider
      | null;
    if (payload.gambarSampul !== undefined) {
      const coverCheck = validateMadingCoverOwnership({
        authCtx,
        rawCoverUrl: payload.gambarSampul,
        rawStorageProvider: payload.gambarStorageProvider as
          | MadingStorageProvider
          | null
          | undefined,
        existingCoverUrl: existing.gambarSampul,
        existingStorageProvider: existing.gambarStorageProvider as
          | MadingStorageProvider
          | null,
      });
      if (!coverCheck.ok) {
        return NextResponse.json({ error: coverCheck.error }, { status: 400 });
      }
      nextCoverUrl = coverCheck.gambarSampul;
      nextCoverProvider = coverCheck.gambarStorageProvider;
    }

    let nextDetailPosterUrl = existing.gambarPosterDetail;
    let nextDetailPosterProvider = existing.gambarPosterDetailStorageProvider as
      | MadingStorageProvider
      | null;
    if (payload.gambarPosterDetail !== undefined) {
      const detailPosterCheck = validateMadingCoverOwnership({
        authCtx,
        rawCoverUrl: payload.gambarPosterDetail,
        rawStorageProvider: payload.gambarPosterDetailStorageProvider as
          | MadingStorageProvider
          | null
          | undefined,
        existingCoverUrl: existing.gambarPosterDetail,
        existingStorageProvider: existing.gambarPosterDetailStorageProvider as
          | MadingStorageProvider
          | null,
      });
      if (!detailPosterCheck.ok) {
        return NextResponse.json(
          { error: detailPosterCheck.error },
          { status: 400 }
        );
      }
      nextDetailPosterUrl = detailPosterCheck.gambarSampul;
      nextDetailPosterProvider = detailPosterCheck.gambarStorageProvider;
    }

    // Validasi wajib 2 poster (Lanskap + Potret) untuk kiriman non-draf
    const dualPosterCheck = validateDualMadingPosters({
      status: nextStatus,
      gambarSampul: nextCoverUrl,
      gambarPosterDetail: nextDetailPosterUrl,
    });
    if (!dualPosterCheck.ok) {
      return NextResponse.json(
        { error: dualPosterCheck.error },
        { status: 400 }
      );
    }

    const nextPublishedAt =
      nextStatus === "Dipublikasikan"
        ? existing.publishedAt || nowIso
        : existing.publishedAt;

    let updated: typeof madingPosts.$inferSelect | null = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      const nextSlug =
        nextJudul !== existing.judul
          ? await ensureUniqueMadingSlug(nextJudul, existing.id)
          : existing.slug;
      try {
        const [saved] = await db
          .update(madingPosts)
          .set({
            judul: nextJudul,
            slug: nextSlug,
            kategori: nextKategori,
            ringkasan: payload.ringkasan ?? existing.ringkasan,
            konten: payload.konten ?? existing.konten,
            gambarSampul: nextCoverUrl,
            gambarStorageProvider: nextCoverProvider,
            gambarPosterDetail: nextDetailPosterUrl,
            gambarPosterDetailStorageProvider: nextDetailPosterProvider,
            tanggalAgenda: nextTanggalAgenda,
            lokasiAgenda: nextLokasiAgenda,
            isPinned: nextIsPinned,
            status: nextStatus,
            catatanModerasi: nextCatatanModerasi,
            moderatedBy: nextModeratedBy,
            moderatedByUserId: nextModeratedByUserId,
            moderatedAt: nextModeratedAt,
            publishedAt: nextPublishedAt,
            updatedAt: nowIso,
          })
          .where(eq(madingPosts.id, id))
          .returning();
        updated = saved;
        break;
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "";
        if (
          attempt < 2 &&
          nextJudul !== existing.judul &&
          msg.toLowerCase().includes("unique")
        ) {
          continue;
        }
        throw err;
      }
    }

    if (!updated) {
      return NextResponse.json(
        { error: "Gagal memperbarui informasi mading." },
        { status: 500 }
      );
    }

    // Bersihkan berkas poster lama bila diganti atau dihapus (dicek lintas seluruh kolom & kiriman)
    if (existing.gambarSampul && existing.gambarSampul !== updated.gambarSampul) {
      await cleanupMadingCoverIfUnreferenced(
        existing.gambarSampul,
        existing.gambarStorageProvider as MadingStorageProvider | null
      );
    }
    if (
      existing.gambarPosterDetail &&
      existing.gambarPosterDetail !== updated.gambarPosterDetail
    ) {
      await cleanupMadingCoverIfUnreferenced(
        existing.gambarPosterDetail,
        existing.gambarPosterDetailStorageProvider as MadingStorageProvider | null
      );
    }

    await logActivity({
      userId: authCtx.userId,
      userName: authCtx.session.user.name || "Pengguna",
      userRole: authCtx.primaryRole.toLowerCase(),
      action: "UPDATE",
      module: "MADING",
      targetId: updated.id,
      targetName: updated.judul,
      description: isStudentRevising
        ? `Mengirim ulang revisi karya literasi "${updated.judul}" untuk moderasi`
        : `Memperbarui informasi mading "${updated.judul}" (${updated.kategori})`,
      details: {
        kategori: updated.kategori,
        status: updated.status,
        isPinned: updated.isPinned,
      },
      ipAddress: getRequestIp(authCtx.reqHeaders),
    });

    return NextResponse.json({ post: serializeMadingPost(authCtx, updated) });
  } catch (error: unknown) {
    console.error("[PATCH /api/mading/[id]] Error:", error);
    return NextResponse.json(
      { error: "Gagal memperbarui informasi mading." },
      { status: 500 }
    );
  }
}

// DELETE /api/mading/[id] — hapus kiriman mading beserta pembersihan berkas sampul privat
export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canViewMading) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;
  try {
    await ensureMadingTables();
    const [existing] = await db
      .select()
      .from(madingPosts)
      .where(eq(madingPosts.id, id))
      .limit(1);

    if (!existing || !canUserViewMadingPost(authCtx, existing)) {
      return NextResponse.json(
        { error: "Informasi mading tidak ditemukan." },
        { status: 404 }
      );
    }

    const { permissions } = computeMadingPostPermissions(authCtx, existing);
    if (!permissions.canDelete) {
      return NextResponse.json(
        { error: "Akses ditolak. Anda tidak memiliki izin menghapus kiriman ini." },
        { status: 403 }
      );
    }

    // Pastikan siswa yang menghapus masih berstatus aktif (konsisten dengan POST & PATCH)
    if (
      !authCtx.access.canPublishMading &&
      authCtx.access.canSubmitMadingLiterasi
    ) {
      const stuCheck = await verifyActiveStudentForMading(authCtx.userId);
      if (!stuCheck.ok) {
        return NextResponse.json(
          { error: stuCheck.error },
          { status: stuCheck.status }
        );
      }
    }

    await db.delete(madingPosts).where(eq(madingPosts.id, id));

    if (existing.gambarSampul) {
      await cleanupMadingCoverIfUnreferenced(
        existing.gambarSampul,
        existing.gambarStorageProvider as MadingStorageProvider | null
      );
    }
    if (existing.gambarPosterDetail) {
      await cleanupMadingCoverIfUnreferenced(
        existing.gambarPosterDetail,
        existing.gambarPosterDetailStorageProvider as MadingStorageProvider | null
      );
    }

    await logActivity({
      userId: authCtx.userId,
      userName: authCtx.session.user.name || "Pengguna",
      userRole: authCtx.primaryRole.toLowerCase(),
      action: "DELETE",
      module: "MADING",
      targetId: existing.id,
      targetName: existing.judul,
      description: `Menghapus informasi mading "${existing.judul}" (${existing.kategori})`,
      details: {
        kategori: existing.kategori,
        status: existing.status,
        authorName: existing.authorName,
      },
      ipAddress: getRequestIp(authCtx.reqHeaders),
    });

    return NextResponse.json({ success: true, deletedId: existing.id });
  } catch (error: unknown) {
    console.error("[DELETE /api/mading/[id]] Error:", error);
    return NextResponse.json(
      { error: "Gagal menghapus informasi mading." },
      { status: 500 }
    );
  }
}
