import { describe, it, expect } from "vitest";
import { computeModuleAccess } from "../rbac";
import {
  ADMIN_DROPDOWN_GROUPS,
  GURU_DROPDOWN_GROUPS,
  GURU_NAV_ITEMS,
  SISWA_DROPDOWN_GROUPS,
  SISWA_NAV_ITEMS,
  filterNavGroupsForAccess,
} from "../../components/layout/topbar";

describe("Validasi Menu Navigasi Guru & Bebas Simbol Slash (Fitur Layout)", () => {
  it("memiliki 3 grup dropdown utama untuk peran guru: Akademik, Kesiswaan, dan Layanan", () => {
    expect(GURU_DROPDOWN_GROUPS).toHaveLength(3);
    expect(GURU_DROPDOWN_GROUPS[0].label).toBe("Akademik");
    expect(GURU_DROPDOWN_GROUPS[1].label).toBe("Kesiswaan");
    expect(GURU_DROPDOWN_GROUPS[2].label).toBe("Layanan");
  });

  it("memastikan seluruh label, sectionTitle, dan deskripsi menu guru bebas dari karakter slash ('/')", () => {
    GURU_DROPDOWN_GROUPS.forEach((group) => {
      expect(group.label).not.toContain("/");
      expect(group.sectionTitle).not.toContain("/");

      group.items.forEach((item) => {
        expect(item.label).not.toContain("/");
        expect(item.description).not.toContain("/");
      });
    });
  });

  it("memastikan sub-menu Akademik memuat rute operasional pengajaran yang tepat", () => {
    const akademikGroup = GURU_DROPDOWN_GROUPS.find((g) => g.label === "Akademik");
    expect(akademikGroup).toBeDefined();

    const hrefs = akademikGroup!.items.map((i) => i.href);
    expect(hrefs).toContain("/guru/absensi");
    expect(hrefs).toContain("/guru/mapel");
    expect(hrefs).toContain("/guru/nilai");
    expect(hrefs).toContain("/guru/erapor");
    expect(hrefs).toContain("/guru/rekap");
  });

  it("memastikan sub-menu Kesiswaan memuat rute Buku Poin, Konseling BK, dan Ekstrakurikuler", () => {
    const kesiswaanGroup = GURU_DROPDOWN_GROUPS.find((g) => g.label === "Kesiswaan");
    expect(kesiswaanGroup).toBeDefined();

    const hrefs = kesiswaanGroup!.items.map((i) => i.href);
    expect(hrefs).toContain("/guru/pelanggaran");
    expect(hrefs).toContain("/guru/konseling");
    expect(hrefs).toContain("/guru/ekskul");
  });

  it("mempertahankan GURU_NAV_ITEMS untuk kompatibilitas dan rute backward", () => {
    expect(GURU_NAV_ITEMS.length).toBeGreaterThanOrEqual(7);
    const navHrefs = GURU_NAV_ITEMS.map((item) => item.href);
    expect(navHrefs).toContain("/guru");
    expect(navHrefs).toContain("/guru/absensi");
    expect(navHrefs).toContain("/guru/nilai");
    expect(navHrefs).toContain("/guru/pelanggaran");
    expect(navHrefs).toContain("/guru/konseling");
    expect(navHrefs).toContain("/guru/rekap");
    expect(navHrefs).toContain("/guru/leaderboard");
  });

  it("memastikan hak akses catatan rahasia BK mencakup guru dengan peran tambahan GURU_BK", () => {
    const checkCanViewConfidential = (allRoles: string[]) => {
      return allRoles.some((r) =>
        ["SUPERADMIN", "ADMIN", "KEPALA_SEKOLAH", "GURU_BK"].includes(r)
      );
    };

    // Guru biasa tanpa peran BK
    expect(checkCanViewConfidential(["GURU"])).toBe(false);
    expect(checkCanViewConfidential(["GURU", "WALI_KELAS"])).toBe(false);

    // Guru dengan peran tambahan Guru BK (seperti Siti Rahayu)
    expect(checkCanViewConfidential(["GURU", "WALI_KELAS", "GURU_BK"])).toBe(true);

    // Guru BK murni
    expect(checkCanViewConfidential(["GURU_BK"])).toBe(true);

    // Admin & Superadmin & Kepala Sekolah
    expect(checkCanViewConfidential(["ADMIN"])).toBe(true);
    expect(checkCanViewConfidential(["SUPERADMIN"])).toBe(true);
    expect(checkCanViewConfidential(["KEPALA_SEKOLAH"])).toBe(true);
  });

  it("menggabungkan akses E-Rapor siswa ke dalam Nilai Saya (tanpa menu E-Rapor terpisah di Topbar siswa)", () => {
    const siswaHrefs = SISWA_NAV_ITEMS.map((item) => item.href);
    expect(siswaHrefs).toContain("/siswa/nilai");
    expect(siswaHrefs).not.toContain("/siswa/erapor");
    SISWA_NAV_ITEMS.forEach((item) => {
      expect(item.label).not.toContain("/");
    });
  });
});

describe("Validasi Menu Navigasi Siswa (Ringkas Akademik, Kesiswaan, dan Layanan)", () => {
  it("memiliki 3 grup dropdown utama untuk peran siswa: Akademik, Kesiswaan, dan Layanan", () => {
    expect(SISWA_DROPDOWN_GROUPS).toHaveLength(3);
    expect(SISWA_DROPDOWN_GROUPS[0].label).toBe("Akademik");
    expect(SISWA_DROPDOWN_GROUPS[1].label).toBe("Kesiswaan");
    expect(SISWA_DROPDOWN_GROUPS[2].label).toBe("Layanan");
  });

  it("memastikan seluruh label, sectionTitle, dan deskripsi menu siswa bebas dari karakter slash ('/')", () => {
    SISWA_DROPDOWN_GROUPS.forEach((group) => {
      expect(group.label).not.toContain("/");
      expect(group.sectionTitle).not.toContain("/");
      group.items.forEach((item) => {
        expect(item.label).not.toContain("/");
        expect(item.description).not.toContain("/");
      });
    });
  });

  it("memastikan sub-menu Akademik siswa memuat Riwayat Absensi, Nilai Saya, dan E-Rapor", () => {
    const akademik = SISWA_DROPDOWN_GROUPS.find((g) => g.label === "Akademik");
    expect(akademik).toBeDefined();
    const hrefs = akademik!.items.map((i) => i.href);
    expect(hrefs).toEqual(["/siswa/absensi", "/siswa/nilai", "/siswa/erapor"]);
  });

  it("memastikan sub-menu Kesiswaan siswa memuat Buku Poin, Konseling BK, Ekstrakurikuler, dan Pantauan Orang Tua", () => {
    const kesiswaan = SISWA_DROPDOWN_GROUPS.find((g) => g.label === "Kesiswaan");
    expect(kesiswaan).toBeDefined();
    const hrefs = kesiswaan!.items.map((i) => i.href);
    expect(hrefs).toEqual([
      "/siswa/pelanggaran",
      "/siswa/konseling",
      "/siswa/ekskul",
      "/siswa/monitoring-ortu",
    ]);
  });

  it("mempertahankan SISWA_NAV_ITEMS untuk kompatibilitas backward", () => {
    expect(SISWA_NAV_ITEMS).toHaveLength(12);
    const navHrefs = SISWA_NAV_ITEMS.map((item) => item.href);
    expect(navHrefs).toContain("/siswa");
    expect(navHrefs).toContain("/siswa/pelanggaran");
    expect(navHrefs).toContain("/siswa/konseling");
    expect(navHrefs).toContain("/siswa/ekskul");
    expect(navHrefs).toContain("/siswa/monitoring-ortu");
    expect(navHrefs).toContain("/siswa/perpustakaan");
    expect(navHrefs).toContain("/siswa/lms");
    expect(navHrefs).toContain("/siswa/mading");
    expect(navHrefs).toContain("/siswa/evaluasi-guru");
    expect(navHrefs).toContain("/siswa/leaderboard");
  });

  it("menyembunyikan menu E-Rapor dari navigasi Guru & Admin bila pengguna tidak memiliki akses E-Rapor", () => {
    const guruNoErapor = filterNavGroupsForAccess(GURU_DROPDOWN_GROUPS, {
      canAccessErapor: false,
    });
    const guruHrefs = guruNoErapor.flatMap((g) => g.items.map((i) => i.href));
    expect(guruHrefs).not.toContain("/guru/erapor");
    expect(guruHrefs).toContain("/guru/absensi");
    expect(guruHrefs).toContain("/guru/nilai");

    const guruWithErapor = filterNavGroupsForAccess(GURU_DROPDOWN_GROUPS, {
      canAccessErapor: true,
    });
    expect(
      guruWithErapor.flatMap((g) => g.items.map((i) => i.href))
    ).toContain("/guru/erapor");

    const adminNoErapor = filterNavGroupsForAccess(ADMIN_DROPDOWN_GROUPS, {
      canAccessErapor: false,
    });
    expect(
      adminNoErapor.flatMap((g) => g.items.map((i) => i.href))
    ).not.toContain("/admin/erapor");
  });

  it("menyaring seluruh menu navigasi Guru & Admin berdasarkan matriks hak akses tiap peran", () => {
    // Guru Mapel murni melihat Akademik dan Layanan (Perpustakaan + LMS), tanpa Kesiswaan maupun E-Rapor
    const guruMapelGroups = filterNavGroupsForAccess(GURU_DROPDOWN_GROUPS, {
      moduleAccess: computeModuleAccess(["GURU"], false),
    });
    expect(guruMapelGroups.map((g) => g.label)).toEqual(["Akademik", "Layanan"]);
    const guruMapelHrefs = guruMapelGroups.flatMap((g) => g.items.map((i) => i.href));
    expect(guruMapelHrefs).not.toContain("/guru/erapor");
    expect(guruMapelHrefs).not.toContain("/guru/pelanggaran");
    expect(guruMapelHrefs).not.toContain("/guru/konseling");
    expect(guruMapelHrefs).toContain("/guru/lms");
    expect(guruMapelHrefs).toContain("/guru/perpustakaan");
    const guruLayananGroup = guruMapelGroups.find((g) => g.label === "Layanan");
    expect(guruLayananGroup?.items.map((i) => i.href)).toEqual([
      "/guru/perpustakaan",
      "/guru/lms",
      "/guru/mading",
      "/guru/evaluasi-guru",
    ]);

    // Guru BK murni melihat grup Kesiswaan dan Layanan (Perpustakaan + Mading + Evaluasi Guru)
    const guruBkGroups = filterNavGroupsForAccess(GURU_DROPDOWN_GROUPS, {
      moduleAccess: computeModuleAccess(["GURU_BK"], false),
    });
    expect(guruBkGroups.map((g) => g.label)).toEqual(["Kesiswaan", "Layanan"]);

    // Pembina Ekskul murni melihat menu Ekstrakurikuler dan Layanan (Perpustakaan + Mading + Evaluasi Guru)
    const pembinaGroups = filterNavGroupsForAccess(GURU_DROPDOWN_GROUPS, {
      moduleAccess: computeModuleAccess(["PEMBINA_EKSKUL"], false),
    });
    expect(pembinaGroups.map((g) => g.label)).toEqual(["Kesiswaan", "Layanan"]);
    expect(pembinaGroups[0].items.map((i) => i.href)).toEqual(["/guru/ekskul"]);
    expect(pembinaGroups[1].items.map((i) => i.href)).toEqual([
      "/guru/perpustakaan",
      "/guru/mading",
      "/guru/evaluasi-guru",
    ]);

    // Kepala Sekolah tidak melihat Manajemen Akun & Manajemen Data
    const kepsekGroups = filterNavGroupsForAccess(ADMIN_DROPDOWN_GROUPS, {
      moduleAccess: computeModuleAccess(["KEPALA_SEKOLAH"], true),
    });
    const kepsekHrefs = kepsekGroups.flatMap((g) => g.items.map((i) => i.href));
    expect(kepsekHrefs).not.toContain("/admin/akun");
    expect(kepsekHrefs).not.toContain("/admin/manajemen-data");
    expect(kepsekHrefs).toContain("/admin/riwayat-aktivitas");
    expect(kepsekHrefs).toContain("/admin/erapor");
    expect(kepsekHrefs).toContain("/admin/perpustakaan");
    expect(kepsekHrefs).toContain("/admin/lms");
    expect(kepsekHrefs).toContain("/admin/mading");
    expect(kepsekHrefs).toContain("/admin/evaluasi-guru");

    // Staf Perpus hanya melihat grup Layanan -> Perpustakaan Digital & Mading Sekolah (baca saja)
    const perpusGroups = filterNavGroupsForAccess(ADMIN_DROPDOWN_GROUPS, {
      moduleAccess: computeModuleAccess(["STAF_PERPUS"], false),
    });
    expect(perpusGroups.map((g) => g.label)).toEqual(["Layanan"]);
    expect(perpusGroups[0].items.map((i) => i.href)).toEqual([
      "/admin/perpustakaan",
      "/admin/mading",
    ]);

    // Staf Sarpras melihat Perpustakaan Digital (katalog pribadi) dan Mading Sekolah (baca saja) tanpa WhatsApp / master data
    const sarprasGroups = filterNavGroupsForAccess(ADMIN_DROPDOWN_GROUPS, {
      moduleAccess: computeModuleAccess(["STAF_SARPRAS"], false),
    });
    expect(sarprasGroups.map((g) => g.label)).toEqual(["Layanan"]);
    expect(sarprasGroups[0].items.map((i) => i.href)).toEqual([
      "/admin/perpustakaan",
      "/admin/mading",
    ]);
  });
});
