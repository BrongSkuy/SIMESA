import { describe, it, expect } from "vitest";
import { computeModuleAccess } from "../rbac";
import {
  MADING_CATEGORIES,
  MADING_STATUSES,
  buildMadingWhatsappMessage,
  formatAgendaDateLong,
  formatMadingTimestampWib,
  generateMadingSlug,
  getMadingCategoryStyle,
  getMadingStatusStyle,
  isValidCalendarDate,
  parseAgendaCalendarParts,
  resolveInitialMadingState,
  sortMadingPosts,
} from "../mading";
import {
  getMimeTypeForFileName,
  isInlinePreviewableMime,
} from "../file-storage";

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
      }
      for (const st of MADING_STATUSES) {
        const style = getMadingStatusStyle(st);
        expect(style.label).not.toContain("/");
        expect(style.label.toLowerCase()).not.toContain("taruna");
      }
    });
  });

  describe("Dukungan MIME Gambar WebP pada File Storage Privat", () => {
    it("mengenali ekstensi .webp sebagai image/webp yang dapat dipratinjau inline", () => {
      expect(getMimeTypeForFileName("sampul-mading.webp")).toBe("image/webp");
      expect(getMimeTypeForFileName("foto.JPG")).toBe("image/jpeg");
      expect(isInlinePreviewableMime("image/webp")).toBe(true);
      expect(isInlinePreviewableMime("image/png")).toBe(true);
    });
  });
});
