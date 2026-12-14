import { describe, it, expect } from "vitest";
import {
  APP_ROLES,
  ROLE_CONFIGS,
  STAFF_CREATABLE_ROLES,
  TEACHER_CATEGORY_ROLES,
  isTeacherCategoryRole,
  parseRoleMetadata,
  sanitizeAdditionalTeacherRoles,
  computeModuleAccess,
  canAccessNavHref,
} from "../rbac";

describe("Manajemen Akun & Multi-Role RBAC Helpers", () => {
  it("mengecualikan peran SISWA dari daftar pembuatan akun staf dan guru", () => {
    expect(STAFF_CREATABLE_ROLES).not.toContain("SISWA");
    expect(STAFF_CREATABLE_ROLES).toContain("SUPERADMIN");
    expect(STAFF_CREATABLE_ROLES).toContain("ADMIN");
    expect(STAFF_CREATABLE_ROLES).toContain("KEPALA_SEKOLAH");
    expect(STAFF_CREATABLE_ROLES).toContain("GURU");
    expect(STAFF_CREATABLE_ROLES).toContain("GURU_BK");
    expect(STAFF_CREATABLE_ROLES).toContain("STAF_PERPUS");
    expect(STAFF_CREATABLE_ROLES).toContain("STAF_SARPRAS");
    expect(STAFF_CREATABLE_ROLES.length).toBe(APP_ROLES.length - 1);
  });

  it("mengenali seluruh peran utama kategori guru yang dapat merangkap peran tambahan", () => {
    for (const role of TEACHER_CATEGORY_ROLES) {
      expect(isTeacherCategoryRole(role)).toBe(true);
    }
    expect(isTeacherCategoryRole("guru_bk")).toBe(true);
    expect(isTeacherCategoryRole("SUPERADMIN")).toBe(false);
    expect(isTeacherCategoryRole("KEPALA_SEKOLAH")).toBe(false);
    expect(isTeacherCategoryRole("SISWA")).toBe(false);
    expect(isTeacherCategoryRole(null)).toBe(false);
  });

  it("memvalidasi dan memformat peran tambahan guru beserta metadata kelas dan ekskul", () => {
    const result = sanitizeAdditionalTeacherRoles("GURU", [
      { role: "wali_kelas", kelas: "X-A" },
      { role: "GURU_BK" },
      { role: "PEMBINA_EKSKUL", ekskul: "Pramuka" },
      { role: "WALI_KELAS", kelas: "X-B" }, // duplikat harus diabaikan
      { role: "SUPERADMIN" }, // peran non-guru tambahan harus ditolak
    ]);

    expect(result).toHaveLength(3);
    expect(result[0]).toEqual({
      role: "WALI_KELAS",
      metadata: JSON.stringify({ kelas: "X-A" }),
      kelas: "X-A",
    });
    expect(result[1]).toEqual({
      role: "GURU_BK",
      metadata: null,
    });
    expect(result[2]).toEqual({
      role: "PEMBINA_EKSKUL",
      metadata: JSON.stringify({ ekskul: "Pramuka" }),
    });
  });

  it("mengizinkan Guru BK murni merangkap peran tambahan guru lainnya tanpa menduplikasi peran utamanya", () => {
    const result = sanitizeAdditionalTeacherRoles("GURU_BK", [
      { role: "GURU_BK" }, // sama dengan peran utama -> di-skip
      { role: "PEMBINA_EKSKUL", ekskul: "PMR" },
      { role: "GURU_PIKET" },
    ]);

    expect(result).toHaveLength(2);
    expect(result.map((r) => r.role)).toEqual(["PEMBINA_EKSKUL", "GURU_PIKET"]);
  });

  it("menolak seluruh peran tambahan guru jika peran utama bukan kategori guru", () => {
    expect(
      sanitizeAdditionalTeacherRoles("KEPALA_SEKOLAH", [
        { role: "WALI_KELAS", kelas: "X-A" },
      ])
    ).toEqual([]);
    expect(
      sanitizeAdditionalTeacherRoles("SISWA", [{ role: "GURU_BK" }])
    ).toEqual([]);
  });

  it("mem-parsing metadata JSON peran tambahan secara aman", () => {
    expect(parseRoleMetadata('{"kelas":"XI-A"}')).toEqual({ kelas: "XI-A" });
    expect(parseRoleMetadata("invalid-json")).toEqual({});
    expect(parseRoleMetadata(null)).toEqual({});
  });

  it("memastikan label dan deskripsi ROLE_CONFIGS tidak mengandung karakter garis miring", () => {
    Object.values(ROLE_CONFIGS).forEach((cfg) => {
      expect(cfg.label).not.toContain("/");
      expect(cfg.description).not.toContain("/");
    });
  });

  it("menangani metadata kosong saat memilih WALI_KELAS atau PEMBINA_EKSKUL tanpa kelas atau ekskul", () => {
    const result = sanitizeAdditionalTeacherRoles("GURU", [
      { role: "WALI_KELAS", kelas: "   " },
      { role: "PEMBINA_EKSKUL", ekskul: "" },
    ]);
    expect(result).toEqual([
      { role: "WALI_KELAS", metadata: null },
      { role: "PEMBINA_EKSKUL", metadata: null },
    ]);
  });
});

describe("Matriks Hak Akses Modul Terpusat (computeModuleAccess & canAccessNavHref)", () => {
  it("memberikan akses penuh termasuk reset sistem hanya untuk SUPERADMIN, sedangkan ADMIN tanpa reset sistem", () => {
    const sa = computeModuleAccess(["SUPERADMIN"], true);
    expect(sa.canResetSystem).toBe(true);
    expect(sa.canCreateAccounts).toBe(true);
    expect(sa.canAccessDataManagement).toBe(true);
    expect(sa.canManageAccounts).toBe(true);
    expect(sa.canPublishSpk).toBe(true);

    const admin = computeModuleAccess(["ADMIN"], true);
    expect(admin.canResetSystem).toBe(false);
    expect(admin.canCreateAccounts).toBe(false);
    expect(admin.canAccessDataManagement).toBe(true);
    expect(admin.canManageAccounts).toBe(true);
    expect(admin.canEditMasterData).toBe(true);
    expect(admin.canPublishSpk).toBe(true);
  });

  it("membatasi KEPALA_SEKOLAH pada mode pemantauan (hanya baca) dan memblokir manajemen akun & data sistem", () => {
    const ks = computeModuleAccess(["KEPALA_SEKOLAH"], true);
    expect(ks.isExecutiveReadOnly).toBe(true);
    expect(ks.canViewMasterData).toBe(true);
    expect(ks.canEditMasterData).toBe(false);
    expect(ks.canViewCounseling).toBe(true);
    expect(ks.canManageCounseling).toBe(false);
    expect(ks.canViewViolations).toBe(true);
    expect(ks.canManageViolations).toBe(false);
    expect(ks.canViewSpkConfig).toBe(true);
    expect(ks.canEditSpkConfig).toBe(false);
    expect(ks.canPublishSpk).toBe(false);
    expect(ks.canManageAccounts).toBe(false);
    expect(ks.canAccessDataManagement).toBe(false);
    expect(ks.canResetSystem).toBe(false);
    expect(canAccessNavHref("/admin/akun", ks)).toBe(false);
    expect(canAccessNavHref("/admin/manajemen-data", ks)).toBe(false);
    expect(canAccessNavHref("/admin/riwayat-aktivitas", ks)).toBe(true);
  });

  it("mengisolasi STAF_PERPUS dan STAF_SARPRAS dari seluruh modul akademik, kesiswaan, SPK, dan akun", () => {
    for (const role of ["STAF_PERPUS", "STAF_SARPRAS"] as const) {
      const access = computeModuleAccess([role], false);
      expect(access.canViewMasterData).toBe(false);
      expect(access.canEditMasterData).toBe(false);
      expect(access.canViewAttendance).toBe(false);
      expect(access.canViewGrades).toBe(false);
      expect(access.canViewCounseling).toBe(false);
      expect(access.canViewViolations).toBe(false);
      expect(access.canViewLeaderboard).toBe(false);
      expect(access.canManageAccounts).toBe(false);
      expect(access.canAccessDataManagement).toBe(false);
      expect(access.canViewDashboardStats).toBe(false);
      expect(canAccessNavHref("/admin/siswa", access)).toBe(false);
      expect(canAccessNavHref("/admin/akun", access)).toBe(false);
      expect(canAccessNavHref("/admin", access)).toBe(true);
    }
  });

  it("memisahkan kewenangan antar peran guru (GURU Mapel, WALI_KELAS, GURU_BK, GURU_PIKET, PEMBINA_EKSKUL)", () => {
    const guru = computeModuleAccess(["GURU"], false);
    expect(guru.canRecordAttendance).toBe(true);
    expect(guru.canManageGrades).toBe(true);
    expect(guru.canViewCounseling).toBe(false);
    expect(guru.canViewViolations).toBe(false);

    const wali = computeModuleAccess(["WALI_KELAS"], true);
    expect(wali.canAccessErapor).toBe(true);
    expect(wali.canManageViolations).toBe(true);
    expect(wali.canManageViolationTypes).toBe(false);
    expect(wali.canViewCounseling).toBe(false);

    const bk = computeModuleAccess(["GURU_BK"], false);
    expect(bk.canManageCounseling).toBe(true);
    expect(bk.canManageViolations).toBe(true);
    expect(bk.canManageViolationTypes).toBe(true);
    expect(bk.canViewAttendance).toBe(false);
    expect(bk.canViewGrades).toBe(false);

    const piket = computeModuleAccess(["GURU_PIKET"], false);
    expect(piket.canRecordAttendance).toBe(true);
    expect(piket.canManageViolations).toBe(true);
    expect(piket.canViewGrades).toBe(false);
    expect(piket.canViewCounseling).toBe(false);

    const ekskul = computeModuleAccess(["PEMBINA_EKSKUL"], false);
    expect(ekskul.canViewAttendance).toBe(false);
    expect(ekskul.canViewGrades).toBe(false);
    expect(ekskul.canViewCounseling).toBe(false);
    expect(ekskul.canViewViolations).toBe(false);
    expect(ekskul.canViewLeaderboard).toBe(true);
    expect(ekskul.canViewExtracurricular).toBe(true);
    expect(ekskul.canManageExtracurricularMembers).toBe(true);
    expect(ekskul.canManageExtracurricularMaster).toBe(false);
    expect(canAccessNavHref("/guru/ekskul", ekskul)).toBe(true);
    expect(canAccessNavHref("/admin/ekskul", ekskul)).toBe(false);

    // Guru biasa tanpa peran PEMBINA_EKSKUL tidak mengakses modul Ekskul
    expect(guru.canViewExtracurricular).toBe(false);
    expect(canAccessNavHref("/guru/ekskul", guru)).toBe(false);

    // Kepala Sekolah dapat memantau Ekskul (read-only), Admin & Superadmin kelola penuh
    const ks = computeModuleAccess(["KEPALA_SEKOLAH"], true);
    expect(ks.canViewExtracurricular).toBe(true);
    expect(ks.canManageExtracurricularMaster).toBe(false);
    expect(ks.canManageExtracurricularMembers).toBe(false);
    expect(canAccessNavHref("/admin/ekskul", ks)).toBe(true);

    const admin = computeModuleAccess(["ADMIN"], true);
    expect(admin.canViewExtracurricular).toBe(true);
    expect(admin.canManageExtracurricularMaster).toBe(true);
    expect(admin.canManageExtracurricularMembers).toBe(true);
    expect(canAccessNavHref("/admin/ekskul", admin)).toBe(true);
  });

  it("menggabungkan izin dengan benar untuk guru multi-role (GURU + GURU_BK + WALI_KELAS)", () => {
    const multi = computeModuleAccess(["GURU", "GURU_BK", "WALI_KELAS"], true);
    expect(multi.canRecordAttendance).toBe(true);
    expect(multi.canManageGrades).toBe(true);
    expect(multi.canAccessErapor).toBe(true);
    expect(multi.canManageCounseling).toBe(true);
    expect(multi.canManageViolations).toBe(true);
    expect(multi.canManageAccounts).toBe(false);
  });

  it("menerapkan matriks hak akses Mading Sekolah (Fitur 7) secara akurat pada seluruh peran", () => {
    const admin = computeModuleAccess(["ADMIN"], true);
    expect(admin.canViewMading).toBe(true);
    expect(admin.canPublishMading).toBe(true);
    expect(admin.canModerateMading).toBe(true);
    expect(admin.canPinMading).toBe(true);
    expect(admin.canBroadcastMadingWhatsapp).toBe(true);

    const kepsek = computeModuleAccess(["KEPALA_SEKOLAH"], true);
    expect(kepsek.isExecutiveReadOnly).toBe(true);
    expect(kepsek.canViewMading).toBe(true);
    expect(kepsek.canPublishMading).toBe(true);
    expect(kepsek.canModerateMading).toBe(true);
    expect(kepsek.canPinMading).toBe(true);
    expect(kepsek.canBroadcastMadingWhatsapp).toBe(false);

    const guru = computeModuleAccess(["GURU"], false);
    expect(guru.canViewMading).toBe(true);
    expect(guru.canPublishMading).toBe(true);
    expect(guru.canModerateMading).toBe(true);
    expect(guru.canPinMading).toBe(false);
    expect(guru.canBroadcastMadingWhatsapp).toBe(false);

    for (const staffRole of ["STAF_PERPUS", "STAF_SARPRAS"] as const) {
      const staff = computeModuleAccess([staffRole], false);
      expect(staff.canViewMading).toBe(true);
      expect(staff.canPublishMading).toBe(false);
      expect(staff.canModerateMading).toBe(false);
      expect(staff.canPinMading).toBe(false);
      expect(staff.canSubmitMadingLiterasi).toBe(false);
      expect(canAccessNavHref("/admin/mading", staff)).toBe(true);
    }

    const siswa = computeModuleAccess(["SISWA"], false);
    expect(siswa.canViewMading).toBe(true);
    expect(siswa.canPublishMading).toBe(false);
    expect(siswa.canModerateMading).toBe(false);
    expect(siswa.canPinMading).toBe(false);
    expect(siswa.canSubmitMadingLiterasi).toBe(true);
    expect(canAccessNavHref("/siswa/mading", siswa)).toBe(true);
  });
});
