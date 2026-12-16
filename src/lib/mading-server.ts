import { db } from "@/db";
import { madingPosts, students, type MadingPost } from "@/db/schema";
import { and, eq, ne, or } from "drizzle-orm";
import type { RequestAuthContext } from "@/lib/rbac-server";
import {
  assertSafeRelativePathname,
  removePrivateFileIfExists,
} from "@/lib/file-storage";
import { ensureMadingTables } from "@/lib/mading-db";
import {
  generateMadingSlug,
  MADING_FILES_API_PREFIX,
  sanitizeMadingUserSegment,
  sortMadingPosts,
  type MadingCategory,
  type MadingPostItem,
  type MadingPostPermissions,
  type MadingStatus,
  type MadingStorageProvider,
  type MadingSummaryStats,
} from "@/lib/mading";
import { getTodayWIB } from "@/lib/utils";

/**
 * Memastikan akun SISWA terikat pada profil siswa berstatus aktif untuk aksi tulis/unggah.
 */
export async function verifyActiveStudentForMading(
  userId: string
): Promise<
  | { ok: true; student: typeof students.$inferSelect }
  | { ok: false; status: number; error: string }
> {
  const [student] = await db
    .select()
    .from(students)
    .where(eq(students.userId, userId))
    .limit(1);

  if (!student) {
    return {
      ok: false,
      status: 404,
      error: "Profil siswa tidak ditemukan untuk akun Anda.",
    };
  }
  if (student.status !== "aktif") {
    return {
      ok: false,
      status: 403,
      error:
        "Akun siswa nonaktif hanya dapat membaca papan mading dan tidak dapat mengirim karya baru.",
    };
  }
  return { ok: true, student };
}

/**
 * Menghitung hak akses per kiriman mading di server agar UI dan API 100% sinkron.
 */
export function computeMadingPostPermissions(
  authCtx: RequestAuthContext,
  post: Pick<
    MadingPost,
    "authorUserId" | "kategori" | "status"
  >
): { isMine: boolean; permissions: MadingPostPermissions } {
  const isMine = post.authorUserId === authCtx.userId;
  const isAdmin = authCtx.access.isAdmin;

  const canEdit =
    isAdmin ||
    (isMine && authCtx.access.canPublishMading) ||
    (isMine &&
      authCtx.access.canSubmitMadingLiterasi &&
      (post.status === "Menunggu Moderasi" || post.status === "Ditolak"));

  const canDelete =
    isAdmin ||
    (isMine && authCtx.access.canPublishMading) ||
    (isMine &&
      authCtx.access.canSubmitMadingLiterasi &&
      (post.status === "Menunggu Moderasi" || post.status === "Ditolak"));

  const canModerate =
    authCtx.access.canModerateMading &&
    post.kategori === "Karya Literasi Siswa" &&
    (post.status === "Menunggu Moderasi" ||
      (isAdmin && post.status === "Ditolak"));

  const canPin =
    authCtx.access.canPinMading && post.status === "Dipublikasikan";

  const canBroadcast =
    authCtx.access.canBroadcastMadingWhatsapp &&
    post.kategori === "Pengumuman Resmi" &&
    post.status === "Dipublikasikan";

  return {
    isMine,
    permissions: {
      canEdit,
      canDelete,
      canModerate,
      canPin,
      canBroadcast,
    },
  };
}

/**
 * Memeriksa apakah user saat ini berhak melihat kiriman mading tertentu.
 */
export function canUserViewMadingPost(
  authCtx: RequestAuthContext,
  post: Pick<MadingPost, "authorUserId" | "kategori" | "status">
): boolean {
  if (!authCtx.access.canViewMading) return false;
  if (authCtx.access.isAdmin) return true;
  if (post.status === "Dipublikasikan") return true;
  if (post.authorUserId === authCtx.userId) return true;
  if (
    authCtx.access.canModerateMading &&
    post.kategori === "Karya Literasi Siswa" &&
    (post.status === "Menunggu Moderasi" || post.status === "Ditolak")
  ) {
    return true;
  }
  return false;
}

export function serializeMadingPost(
  authCtx: RequestAuthContext,
  post: MadingPost
): MadingPostItem {
  const { isMine, permissions } = computeMadingPostPermissions(authCtx, post);
  return {
    id: post.id,
    judul: post.judul,
    slug: post.slug,
    kategori: post.kategori as MadingCategory,
    ringkasan: post.ringkasan,
    konten: post.konten,
    gambarSampul: post.gambarSampul,
    gambarStorageProvider:
      (post.gambarStorageProvider as MadingStorageProvider | null) ?? null,
    gambarPosterDetail: post.gambarPosterDetail,
    gambarPosterDetailStorageProvider:
      (post.gambarPosterDetailStorageProvider as MadingStorageProvider | null) ??
      null,
    tanggalAgenda: post.tanggalAgenda,
    lokasiAgenda: post.lokasiAgenda,
    authorUserId: post.authorUserId,
    authorName: post.authorName,
    authorRole: post.authorRole,
    isPinned: Boolean(post.isPinned),
    status: post.status as MadingStatus,
    catatanModerasi: post.catatanModerasi,
    moderatedBy: post.moderatedBy,
    moderatedByUserId: post.moderatedByUserId,
    moderatedAt: post.moderatedAt,
    broadcastedAt: post.broadcastedAt,
    publishedAt: post.publishedAt,
    createdAt: post.createdAt,
    updatedAt: post.updatedAt,
    isMine,
    permissions,
  };
}

/**
 * Menghasilkan slug unik pada tabel `mading_posts`.
 */
export async function ensureUniqueMadingSlug(
  judul: string,
  excludeId?: string
): Promise<string> {
  const base = generateMadingSlug(judul);
  let candidate = base;
  let counter = 2;

  for (let i = 0; i < 30; i++) {
    const [existing] = await db
      .select({ id: madingPosts.id })
      .from(madingPosts)
      .where(
        excludeId
          ? and(eq(madingPosts.slug, candidate), ne(madingPosts.id, excludeId))
          : eq(madingPosts.slug, candidate)
      )
      .limit(1);

    if (!existing) return candidate;
    candidate = `${base.slice(0, 64)}-${counter}`;
    counter++;
  }

  return `${base.slice(0, 58)}-${crypto.randomUUID().slice(0, 6)}`;
}

/**
 * Memvalidasi kepemilikan gambar sampul privat saat POST / PATCH mading
 * agar pengguna tidak dapat menautkan URL eksternal atau berkas privat milik pengguna lain.
 */
export function validateMadingCoverOwnership(params: {
  authCtx: RequestAuthContext;
  rawCoverUrl?: string | null;
  rawStorageProvider?: MadingStorageProvider | null;
  existingCoverUrl?: string | null;
  existingStorageProvider?: MadingStorageProvider | null;
}):
  | {
      ok: true;
      gambarSampul: string | null;
      gambarStorageProvider: MadingStorageProvider | null;
    }
  | { ok: false; error: string } {
  const trimmed = params.rawCoverUrl?.trim() || "";
  if (!trimmed) {
    return { ok: true, gambarSampul: null, gambarStorageProvider: null };
  }

  // Izinkan mempertahankan gambar lama saat mengedit tanpa mengubah sampul
  if (params.existingCoverUrl && trimmed === params.existingCoverUrl) {
    return {
      ok: true,
      gambarSampul: trimmed,
      gambarStorageProvider:
        params.existingStorageProvider ||
        params.rawStorageProvider ||
        "LOCAL",
    };
  }

  if (!trimmed.startsWith(MADING_FILES_API_PREFIX)) {
    return {
      ok: false,
      error:
        "Gambar sampul harus diunggah melalui tombol unggah resmi Mading Sekolah.",
    };
  }

  let safePathname: string;
  try {
    safePathname = assertSafeRelativePathname(
      trimmed.slice(MADING_FILES_API_PREFIX.length)
    );
  } catch {
    return { ok: false, error: "Jalur gambar sampul tidak valid." };
  }

  if (!safePathname.startsWith("mading/")) {
    return {
      ok: false,
      error: "Jalur gambar sampul harus berasal dari modul Mading.",
    };
  }

  const ownerSegment = sanitizeMadingUserSegment(params.authCtx.userId);
  if (!params.authCtx.access.isAdmin) {
    if (!ownerSegment || ownerSegment === "anon") {
      return {
        ok: false,
        error: "Akses ditolak: Identitas pengguna tidak valid.",
      };
    }
    const expectedPrefix = `mading/${ownerSegment}/`;
    if (!safePathname.startsWith(expectedPrefix)) {
      return {
        ok: false,
        error:
          "Akses ditolak: Gambar sampul yang dipilih bukan milik akun Anda.",
      };
    }
  }

  const resolvedProvider: MadingStorageProvider =
    params.rawStorageProvider === "BLOB_PRIVATE"
      ? "BLOB_PRIVATE"
      : params.rawStorageProvider === "LOCAL"
        ? "LOCAL"
        : process.env.BLOB_READ_WRITE_TOKEN?.trim()
          ? "BLOB_PRIVATE"
          : "LOCAL";

  return {
    ok: true,
    gambarSampul: `${MADING_FILES_API_PREFIX}${safePathname}`,
    gambarStorageProvider: resolvedProvider,
  };
}

/**
 * Verifikasi ketat izin baca gambar sampul privat pada `GET /api/mading/files/[...pathname]`.
 */
export async function authorizeMadingFileAccess(
  authCtx: RequestAuthContext,
  safePathname: string
): Promise<{ allowed: boolean; error?: string }> {
  if (!safePathname.startsWith("mading/")) {
    return { allowed: false, error: "Gambar sampul tidak ditemukan" };
  }
  if (!authCtx.access.canViewMading) {
    return { allowed: false, error: "Akses ditolak." };
  }
  if (authCtx.access.isAdmin) {
    return { allowed: true };
  }

  // Pemilik unggahan sendiri (mendukung pratinjau langsung sebelum form disimpan)
  const ownerSegment = sanitizeMadingUserSegment(authCtx.userId);
  if (ownerSegment && ownerSegment !== "anon") {
    const ownerPrefix = `mading/${ownerSegment}/`;
    if (safePathname.startsWith(ownerPrefix)) {
      return { allowed: true };
    }
  }

  await ensureMadingTables();
  const targetUrl = `${MADING_FILES_API_PREFIX}${safePathname}`;
  const matchingPosts = await db
    .select()
    .from(madingPosts)
    .where(
      or(
        eq(madingPosts.gambarSampul, targetUrl),
        eq(madingPosts.gambarPosterDetail, targetUrl)
      )
    )
    .all();

  if (matchingPosts.length === 0) {
    return {
      allowed: false,
      error: "Anda tidak memiliki izin mengakses gambar sampul ini.",
    };
  }

  const anyVisible = matchingPosts.some((post) =>
    canUserViewMadingPost(authCtx, post)
  );
  if (anyVisible) {
    return { allowed: true };
  }

  return {
    allowed: false,
    error: "Anda tidak memiliki izin mengakses gambar sampul ini.",
  };
}

/**
 * Menghapus berkas gambar sampul privat jika tidak lagi direferensikan oleh kiriman lain.
 */
export async function cleanupMadingCoverIfUnreferenced(
  coverUrl?: string | null,
  storageProvider?: MadingStorageProvider | null,
  excludePostId?: string
): Promise<void> {
  if (!coverUrl || !coverUrl.startsWith(MADING_FILES_API_PREFIX)) return;

  await ensureMadingTables();
  const matchEitherColumn = or(
    eq(madingPosts.gambarSampul, coverUrl),
    eq(madingPosts.gambarPosterDetail, coverUrl)
  );
  const [otherRef] = await db
    .select({ id: madingPosts.id })
    .from(madingPosts)
    .where(
      excludePostId
        ? and(matchEitherColumn, ne(madingPosts.id, excludePostId))
        : matchEitherColumn
    )
    .limit(1);

  if (!otherRef) {
    await removePrivateFileIfExists(coverUrl, storageProvider || null);
  }
}

/**
 * Mengambil daftar kiriman mading beserta ringkasan KPI sesuai hak akses peran.
 */
export async function listMadingPostsForUser(
  authCtx: RequestAuthContext,
  filters: {
    scope?: string | null;
    kategori?: string | null;
    search?: string | null;
  }
): Promise<{
  posts: MadingPostItem[];
  stats: MadingSummaryStats;
}> {
  await ensureMadingTables();

  let allVisibleRows: MadingPost[];
  if (authCtx.access.isAdmin) {
    allVisibleRows = await db.select().from(madingPosts).all();
  } else if (authCtx.access.canModerateMading) {
    allVisibleRows = await db
      .select()
      .from(madingPosts)
      .where(
        or(
          eq(madingPosts.status, "Dipublikasikan"),
          eq(madingPosts.authorUserId, authCtx.userId),
          and(
            eq(madingPosts.kategori, "Karya Literasi Siswa"),
            or(
              eq(madingPosts.status, "Menunggu Moderasi"),
              eq(madingPosts.status, "Ditolak")
            )
          )
        )
      )
      .all();
  } else if (authCtx.access.canSubmitMadingLiterasi) {
    allVisibleRows = await db
      .select()
      .from(madingPosts)
      .where(
        or(
          eq(madingPosts.status, "Dipublikasikan"),
          eq(madingPosts.authorUserId, authCtx.userId)
        )
      )
      .all();
  } else {
    allVisibleRows = await db
      .select()
      .from(madingPosts)
      .where(eq(madingPosts.status, "Dipublikasikan"))
      .all();
  }

  const todayWib = getTodayWIB();
  const publishedRows = allVisibleRows.filter(
    (p) => p.status === "Dipublikasikan"
  );
  const stats: MadingSummaryStats = {
    totalPublished: publishedRows.length,
    pinnedCount: publishedRows.filter((p) => Boolean(p.isPinned)).length,
    upcomingAgendaCount: publishedRows.filter(
      (p) =>
        p.kategori === "Agenda Kegiatan" &&
        Boolean(p.tanggalAgenda) &&
        String(p.tanggalAgenda) >= todayWib
    ).length,
    pendingModerationCount: authCtx.access.canModerateMading
      ? allVisibleRows.filter(
          (p) =>
            p.kategori === "Karya Literasi Siswa" &&
            p.status === "Menunggu Moderasi"
        ).length
      : 0,
    mySubmissionsCount: allVisibleRows.filter(
      (p) => p.authorUserId === authCtx.userId
    ).length,
    prestasiCount: publishedRows.filter(
      (p) => p.kategori === "Prestasi Sekolah"
    ).length,
  };

  // Terapkan filter tab scope
  const scope = (filters.scope || "published").toLowerCase();
  let filtered = allVisibleRows;
  if (scope === "published") {
    filtered = allVisibleRows.filter((p) => p.status === "Dipublikasikan");
  } else if (scope === "agenda") {
    filtered = allVisibleRows.filter(
      (p) =>
        p.status === "Dipublikasikan" && p.kategori === "Agenda Kegiatan"
    );
  } else if (scope === "moderation") {
    filtered = authCtx.access.canModerateMading
      ? allVisibleRows.filter(
          (p) =>
            p.kategori === "Karya Literasi Siswa" &&
            (p.status === "Menunggu Moderasi" || p.status === "Ditolak")
        )
      : [];
  } else if (scope === "mine") {
    filtered = allVisibleRows.filter((p) => p.authorUserId === authCtx.userId);
  } else if (scope === "all") {
    filtered = authCtx.access.isAdmin
      ? allVisibleRows
      : allVisibleRows.filter(
          (p) =>
            p.status === "Dipublikasikan" || p.authorUserId === authCtx.userId
        );
  }

  if (
    filters.kategori &&
    filters.kategori !== "semua" &&
    filters.kategori !== "all"
  ) {
    filtered = filtered.filter((p) => p.kategori === filters.kategori);
  }

  if (filters.search && filters.search.trim()) {
    const q = filters.search.trim().toLowerCase();
    filtered = filtered.filter(
      (p) =>
        p.judul.toLowerCase().includes(q) ||
        p.ringkasan.toLowerCase().includes(q) ||
        p.konten.toLowerCase().includes(q) ||
        p.authorName.toLowerCase().includes(q) ||
        (p.lokasiAgenda || "").toLowerCase().includes(q)
    );
  }

  const sorted =
    scope === "agenda"
      ? [...filtered].sort((a, b) => {
          const dateA = a.tanggalAgenda || "9999-12-31";
          const dateB = b.tanggalAgenda || "9999-12-31";
          const isUpcomingA = dateA >= todayWib ? 0 : 1;
          const isUpcomingB = dateB >= todayWib ? 0 : 1;
          if (isUpcomingA !== isUpcomingB) return isUpcomingA - isUpcomingB;
          // Agenda mendatang diurutkan terdekat dulu; agenda lalu terbaru dulu
          return isUpcomingA === 0
            ? dateA.localeCompare(dateB)
            : dateB.localeCompare(dateA);
        })
      : sortMadingPosts(filtered);

  return {
    posts: sorted.map((row) => serializeMadingPost(authCtx, row)),
    stats,
  };
}
