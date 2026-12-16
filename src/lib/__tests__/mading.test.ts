import { describe, it, expect } from "vitest";
import { computeModuleAccess } from "../rbac";
import {
  MADING_CATEGORIES,
  MADING_POSTER_SPECS,
  MADING_STATUSES,
  buildMadingWhatsappMessage,
  formatAgendaDateLong,
  formatBoardDateWithDay,
  formatMadingTimestampWib,
  generateMadingSlug,
  getAgendaRelativeStatus,
  getMadingCategoryStyle,
  getMadingStatusStyle,
  isValidCalendarDate,
  parseAgendaCalendarParts,
  requiresDualMadingPosters,
  resolveInitialMadingState,
  sortMadingPosts,
  validateDualMadingPosters,
} from "../mading";
import {
  getMimeTypeForFileName,
  isInlinePreviewableMime,
  isMadingImageMime,
  readPrivateFile,
} from "../file-storage";
import {
  canUserViewMadingPost,
  computeMadingPostPermissions,
  validateMadingCoverOwnership,
} from "../mading-server";
import type { RequestAuthContext } from "../rbac-server";
import { SCHOOL_IDENTITY } from "../school-letterhead";

function makeAuthCtx(
  userId: string,
  roles: Parameters<typeof computeModuleAccess>[0],
  canAccessErapor = false
): RequestAuthContext {
  return {
    userId,
    primaryRole: roles[0],
    additionalRoles: roles.slice(1),
    allRoles: [...roles],
    access: computeModuleAccess(roles, canAccessErapor),
    reqHeaders: new Headers(),
    session: {
      user: { id: userId, name: `User ${userId}` },
    } as RequestAuthContext["session"],
  };
}

describe("Mading dan Informasi Sekolah Helpers (Fitur 7)", () => {
  describe("generateMadingSlug", () => {
    it("menormalisasi judul beraksen, simbol ganda, dan spasi menjadi slug URL bersih", () => {
      expect(
        generateMadingSlug("Jadwal PAS Genap 2025/2026 — SMK Penerbangan!")
      ).toBe("jadwal-pas-genap-2025-2026-smk-penerbangan");
      expect(generateMadingSlug("Café & Literasi Aviasi #1")).toBe(
        "cafe-literasi-aviasi-1"
      );
    });

    it("mengembalikan fallback aman jika judul kosong atau hanya berisi simbol", () => {
      expect(generateMadingSlug("   !!!   ")).toBe("informasi-mading");
      expect(generateMadingSlug("")).toBe("informasi-mading");
    });

    it("membatasi panjang slug agar tetap ringkas", () => {
      const longTitle = "pengumuman resmi ".repeat(15);
      const slug = generateMadingSlug(longTitle);
      expect(slug.length).toBeLessThanOrEqual(72);
      expect(slug.endsWith("-")).toBe(false);
    });
  });

  describe("resolveInitialMadingState (Aturan Peran & Moderasi)", () => {
    it("memaksa akun SISWA selalu masuk kategori Karya Literasi Siswa berstatus Menunggu Moderasi tanpa pin", () => {
      const siswaAccess = computeModuleAccess(["SISWA"], false);
      const state = resolveInitialMadingState(siswaAccess, {
        kategori: "Pengumuman Resmi",
        status: "Dipublikasikan",
        isPinned: true,
      });

      expect(state).toEqual({
        kategori: "Karya Literasi Siswa",
        status: "Menunggu Moderasi",
        isPinned: false,
      });
    });

    it("mengizinkan GURU memublikasikan seluruh 4 kategori dan Draf tetapi menolak isPinned", () => {
      const guruAccess = computeModuleAccess(["GURU"], false);
      const published = resolveInitialMadingState(guruAccess, {
        kategori: "Prestasi Sekolah",
        status: "Dipublikasikan",
        isPinned: true,
      });
      expect(published).toEqual({
        kategori: "Prestasi Sekolah",
        status: "Dipublikasikan",
        isPinned: false,
      });

      const draft = resolveInitialMadingState(guruAccess, {
        kategori: "Agenda Kegiatan",
        status: "Draf",
        isPinned: true,
      });
      expect(draft).toEqual({
        kategori: "Agenda Kegiatan",
        status: "Draf",
        isPinned: false,
      });
    });

    it("mengizinkan ADMIN dan KEPALA_SEKOLAH menyematkan (isPinned) kiriman terbit namun tidak untuk Draf", () => {
      for (const role of ["ADMIN", "KEPALA_SEKOLAH"] as const) {
        const access = computeModuleAccess([role], true);
        expect(
          resolveInitialMadingState(access, {
            kategori: "Pengumuman Resmi",
            status: "Dipublikasikan",
            isPinned: true,
          })
        ).toEqual({
          kategori: "Pengumuman Resmi",
          status: "Dipublikasikan",
          isPinned: true,
        });

        expect(
          resolveInitialMadingState(access, {
            kategori: "Pengumuman Resmi",
            status: "Draf",
            isPinned: true,
          })
        ).toEqual({
          kategori: "Pengumuman Resmi",
          status: "Draf",
          isPinned: false,
        });
      }
    });
  });

  describe("sortMadingPosts (Prioritas Disematkan & Terbaru)", () => {
    it("menempatkan kiriman isPinned paling atas lalu mengurutkan berdasarkan waktu terbit terbaru", () => {
      const sorted = sortMadingPosts([
        {
          id: "regular-new",
          isPinned: false,
          publishedAt: "2026-12-14T08:00:00.000Z",
          createdAt: "2026-12-14T08:00:00.000Z",
        },
        {
          id: "pinned-old",
          isPinned: true,
          publishedAt: "2026-12-10T08:00:00.000Z",
          createdAt: "2026-12-10T08:00:00.000Z",
        },
        {
          id: "pinned-new",
          isPinned: true,
          publishedAt: "2026-12-13T08:00:00.000Z",
          createdAt: "2026-12-13T08:00:00.000Z",
        },
        {
          id: "regular-old",
          isPinned: false,
          publishedAt: "2026-12-11T08:00:00.000Z",
          createdAt: "2026-12-11T08:00:00.000Z",
        },
      ]);

      expect(sorted.map((p) => p.id)).toEqual([
        "pinned-new",
        "pinned-old",
        "regular-new",
        "regular-old",
      ]);
    });
  });

  describe("Validasi & Format Tanggal Agenda serta WIB", () => {
    it("memvalidasi tanggal kalender nyata dan menolak tanggal fiktif seperti 30 Februari", () => {
      expect(isValidCalendarDate("2026-12-19")).toBe(true);
      expect(isValidCalendarDate("2028-02-29")).toBe(true);
      expect(isValidCalendarDate("2026-02-29")).toBe(false);
      expect(isValidCalendarDate("2026-02-30")).toBe(false);
      expect(isValidCalendarDate("19-12-2026")).toBe(false);
      expect(isValidCalendarDate("")).toBe(false);
    });

    it("memformat tanggal agenda dan timestamp WIB ke bahasa Indonesia bebas garis miring", () => {
      expect(formatAgendaDateLong("2026-12-19")).toBe("19 Desember 2026");
      expect(parseAgendaCalendarParts("2026-12-19")).toEqual({
        day: "19",
        monthShort: "Des",
        year: "2026",
      });

      const formattedWib = formatMadingTimestampWib("2026-12-14T03:30:00.000Z");
      expect(formattedWib).toBe("14 Desember 2026, 10:30 WIB");
      expect(formattedWib).not.toContain("/");

      expect(formatBoardDateWithDay("2026-12-16")).toBe(
        "Rabu, 16 Desember 2026"
      );
      expect(formatBoardDateWithDay("tidak-valid")).toBe("-");
    });

    it("menghitung status hitung mundur agenda WIB dengan copywriting bersih", () => {
      expect(getAgendaRelativeStatus("2026-12-16", "2026-12-16")).toEqual({
        label: "Hari Ini",
        tone: "today",
        diffDays: 0,
        isPast: false,
      });
      expect(getAgendaRelativeStatus("2026-12-17", "2026-12-16")).toEqual({
        label: "Besok",
        tone: "soon",
        diffDays: 1,
        isPast: false,
      });
      expect(getAgendaRelativeStatus("2026-12-21", "2026-12-16")).toEqual({
        label: "5 Hari Lagi",
        tone: "soon",
        diffDays: 5,
        isPast: false,
      });
      expect(getAgendaRelativeStatus("2026-12-30", "2026-12-16")).toEqual({
        label: "14 Hari Lagi",
        tone: "upcoming",
        diffDays: 14,
        isPast: false,
      });
      expect(getAgendaRelativeStatus("2026-12-10", "2026-12-16")).toEqual({
        label: "Telah Terlaksana",
        tone: "past",
        diffDays: -6,
        isPast: true,
      });
      expect(getAgendaRelativeStatus(null, "2026-12-16")).toBeNull();
      expect(getAgendaRelativeStatus("2026-02-30", "2026-12-16")).toBeNull();
    });
  });

  describe("buildMadingWhatsappMessage & Standar Copywriting SIMESA", () => {
    it("membentuk pesan siaran WhatsApp resmi dengan placeholder personal dan bebas em-dash atau bullet mentah", () => {
      const msg = buildMadingWhatsappMessage({
        judul: "Jadwal Ujian Akhir Semester — Tahun Ajaran Baru",
        kategori: "Pengumuman Resmi",
        ringkasan: "Seluruh siswa wajib hadir tepat waktu.",
        konten: "• Hadir pukul 07.00 WIB.\n- Membawa kartu ujian.",
        tanggalAgenda: "2026-12-20",
        lokasiAgenda: "Hanggar Utama",
      });

      expect(msg).toContain("PENGUMUMAN RESMI SEKOLAH");
      expect(msg).toContain(SCHOOL_IDENTITY.namaSekolahTitle);
      expect(msg).toContain("{{nama_ortu}}");
      expect(msg).toContain("{{nama_siswa}}");
      expect(msg).toContain("20 Desember 2026");
      expect(msg).toContain("Hanggar Utama");
      expect(msg).not.toContain("—");
      expect(msg).not.toContain("•");
      expect(msg.toLowerCase()).not.toContain("taruna");
      expect(msg.toLowerCase()).not.toContain("taruni");
    });

    it("memastikan seluruh label kategori dan status bebas garis miring serta istilah non-resmi", () => {
      for (const cat of MADING_CATEGORIES) {
        expect(cat).not.toContain("/");
        expect(cat.toLowerCase()).not.toContain("taruna");
        const style = getMadingCategoryStyle(cat);
        expect(style.bg).toBeTruthy();
        expect(style.shortLabel).not.toContain("/");
        expect(style.rubricSubtitle).not.toContain("/");
        expect(style.rubricSubtitle).not.toContain("—");
        expect(style.rubricSubtitle.toLowerCase()).not.toContain("taruna");
      }
      for (const st of MADING_STATUSES) {
        const style = getMadingStatusStyle(st);
        expect(style.label).not.toContain("/");
        expect(style.label.toLowerCase()).not.toContain("taruna");
      }
    });
  });

  describe("Dukungan MIME Gambar WebP pada File Storage Privat", () => {
    it("mengenali ekstensi .webp sebagai image/webp dan membatasi inline Mading hanya untuk gambar aman", () => {
      expect(getMimeTypeForFileName("sampul-mading.webp")).toBe("image/webp");
      expect(getMimeTypeForFileName("foto.JPG")).toBe("image/jpeg");
      expect(isInlinePreviewableMime("image/webp")).toBe(true);
      expect(isInlinePreviewableMime("image/png")).toBe(true);

      // F7-01: Mading file endpoint hanya mengizinkan gambar aman (bukan PDF/SVG/HTML)
      expect(isMadingImageMime("image/jpeg")).toBe(true);
      expect(isMadingImageMime("image/png")).toBe(true);
      expect(isMadingImageMime("image/webp")).toBe(true);
      expect(isMadingImageMime("application/pdf")).toBe(false);
      expect(isMadingImageMime("image/svg+xml")).toBe(false);
      expect(isMadingImageMime("text/html")).toBe(false);
    });

    it("dapat membaca seluruh berkas sampul lanskap dan poster detail potret bawaan di src/data/mading-samples/ dengan MIME tepat", async () => {
      const samples = [
        ["mading/samples/sampul-pengumuman-ujian.png", "image/png"],
        ["mading/samples/sampul-agenda-hanggar.jpg", "image/jpeg"],
        ["mading/samples/sampul-prestasi-aeromodelling.webp", "image/webp"],
        ["mading/samples/sampul-literasi-avionika.png", "image/png"],
        ["mading/samples/poster-detail-pengumuman-ujian.png", "image/png"],
        ["mading/samples/poster-detail-agenda-hanggar.jpg", "image/jpeg"],
        [
          "mading/samples/poster-detail-prestasi-aeromodelling.webp",
          "image/webp",
        ],
        ["mading/samples/poster-detail-literasi-avionika.png", "image/png"],
      ] as const;

      for (const [pathname, expectedMime] of samples) {
        const res = await readPrivateFile(pathname);
        expect(res).not.toBeNull();
        expect(res?.contentType).toBe(expectedMime);
        expect((res?.contentLength || 0) > 1024).toBe(true);
      }
    });
  });

  describe("Konsep Wajib Dual-Poster (Lanskap 16:9 & Potret 3:4)", () => {
    it("menetapkan spesifikasi rasio terkunci Lanskap 16:9 dan Potret 3:4 bebas garis miring pada label", () => {
      expect(MADING_POSTER_SPECS.landscape.width).toBe(1280);
      expect(MADING_POSTER_SPECS.landscape.height).toBe(720);
      expect(MADING_POSTER_SPECS.landscape.ratioLabel).toBe("16:9");
      expect(MADING_POSTER_SPECS.landscape.label).not.toContain("/");

      expect(MADING_POSTER_SPECS.portrait.width).toBe(1200);
      expect(MADING_POSTER_SPECS.portrait.height).toBe(1600);
      expect(MADING_POSTER_SPECS.portrait.ratioLabel).toBe("3:4");
      expect(MADING_POSTER_SPECS.portrait.label).not.toContain("/");
    });

    it("mewajibkan kedua poster untuk Dipublikasikan dan Menunggu Moderasi, namun fleksibel untuk Draf", () => {
      expect(requiresDualMadingPosters("Dipublikasikan")).toBe(true);
      expect(requiresDualMadingPosters("Menunggu Moderasi")).toBe(true);
      expect(requiresDualMadingPosters("Draf")).toBe(false);

      expect(
        validateDualMadingPosters({
          status: "Draf",
          gambarSampul: null,
          gambarPosterDetail: null,
        }).ok
      ).toBe(true);

      expect(
        validateDualMadingPosters({
          status: "Dipublikasikan",
          gambarSampul: "/api/mading/files/mading/u1/lanskap.jpg",
          gambarPosterDetail: null,
        }).ok
      ).toBe(false);

      expect(
        validateDualMadingPosters({
          status: "Menunggu Moderasi",
          gambarSampul: null,
          gambarPosterDetail: "/api/mading/files/mading/u1/potret.jpg",
        }).ok
      ).toBe(false);

      expect(
        validateDualMadingPosters({
          status: "Dipublikasikan",
          gambarSampul: "/api/mading/files/mading/u1/lanskap.jpg",
          gambarPosterDetail: "/api/mading/files/mading/u1/potret.jpg",
        }).ok
      ).toBe(true);
    });
  });

  describe("Audit Hardening: Kepemilikan Sampul Privat (F7-02)", () => {
    it("mempertahankan existingStorageProvider BLOB_PRIVATE saat PATCH tidak mengubah sampul meski payload provider kosong", () => {
      const guruCtx = makeAuthCtx("guru-1", ["GURU"]);
      const existingUrl = "/api/mading/files/mading/guru-1/12345-sampul.jpg";
      const res = validateMadingCoverOwnership({
        authCtx: guruCtx,
        rawCoverUrl: existingUrl,
        rawStorageProvider: null,
        existingCoverUrl: existingUrl,
        existingStorageProvider: "BLOB_PRIVATE",
      });

      expect(res).toEqual({
        ok: true,
        gambarSampul: existingUrl,
        gambarStorageProvider: "BLOB_PRIVATE",
      });
    });

    it("menolak tautan eksternal, traversal, modul lain, atau berkas milik pengguna lain untuk non-admin", () => {
      const siswaCtx = makeAuthCtx("siswa-1", ["SISWA"]);

      expect(
        validateMadingCoverOwnership({
          authCtx: siswaCtx,
          rawCoverUrl: "https://evil.example/image.jpg",
        }).ok
      ).toBe(false);

      expect(
        validateMadingCoverOwnership({
          authCtx: siswaCtx,
          rawCoverUrl: "/api/mading/files/lms/materials/rahasia.pdf",
        }).ok
      ).toBe(false);

      expect(
        validateMadingCoverOwnership({
          authCtx: siswaCtx,
          rawCoverUrl: "/api/mading/files/mading/siswa-2/sampul-orang.jpg",
        }).ok
      ).toBe(false);

      expect(
        validateMadingCoverOwnership({
          authCtx: makeAuthCtx("!!!", ["SISWA"]),
          rawCoverUrl: "/api/mading/files/mading/anon/sampul.jpg",
        }).ok
      ).toBe(false);
    });
  });

  describe("Audit Hardening: Matriks Visibilitas & Izin Peran (F7-03 & F7-05)", () => {
    it("melindungi draf guru lain dan antrean siswa lain dari akses baca tidak sah", () => {
      const guruA = makeAuthCtx("guru-a", ["GURU"]);
      const guruB = makeAuthCtx("guru-b", ["GURU"]);
      const siswaA = makeAuthCtx("siswa-a", ["SISWA"]);
      const siswaB = makeAuthCtx("siswa-b", ["SISWA"]);
      const perpus = makeAuthCtx("perpus-1", ["STAF_PERPUS"]);
      const admin = makeAuthCtx("admin-1", ["ADMIN"], true);

      const draftGuruA = {
        authorUserId: "guru-a",
        kategori: "Pengumuman Resmi" as const,
        status: "Draf" as const,
      };
      expect(canUserViewMadingPost(guruA, draftGuruA)).toBe(true);
      expect(canUserViewMadingPost(admin, draftGuruA)).toBe(true);
      expect(canUserViewMadingPost(guruB, draftGuruA)).toBe(false);
      expect(canUserViewMadingPost(siswaA, draftGuruA)).toBe(false);
      expect(canUserViewMadingPost(perpus, draftGuruA)).toBe(false);

      const karyaPendingSiswaA = {
        authorUserId: "siswa-a",
        kategori: "Karya Literasi Siswa" as const,
        status: "Menunggu Moderasi" as const,
      };
      expect(canUserViewMadingPost(siswaA, karyaPendingSiswaA)).toBe(true);
      expect(canUserViewMadingPost(guruB, karyaPendingSiswaA)).toBe(true);
      expect(canUserViewMadingPost(admin, karyaPendingSiswaA)).toBe(true);
      expect(canUserViewMadingPost(siswaB, karyaPendingSiswaA)).toBe(false);
      expect(canUserViewMadingPost(perpus, karyaPendingSiswaA)).toBe(false);

      // Verifikasi izin aksi pada Pengumuman Resmi terbit
      const publishedAnnouncement = {
        authorUserId: "admin-1",
        kategori: "Pengumuman Resmi" as const,
        status: "Dipublikasikan" as const,
      };
      expect(
        computeMadingPostPermissions(admin, publishedAnnouncement).permissions
      ).toEqual({
        canEdit: true,
        canDelete: true,
        canModerate: false,
        canPin: true,
        canBroadcast: true,
      });
      expect(
        computeMadingPostPermissions(perpus, publishedAnnouncement).permissions
      ).toEqual({
        canEdit: false,
        canDelete: false,
        canModerate: false,
        canPin: false,
        canBroadcast: false,
      });
    });
  });
});
