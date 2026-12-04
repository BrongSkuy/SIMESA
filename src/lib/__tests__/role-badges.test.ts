import { describe, expect, it } from "vitest";
import { formatRoleAssignmentSuffix } from "@/components/shared/role-badges-strip";
import {
  APP_ROLES,
  ROLE_CONFIGS,
  getRoleBadgeClass,
  normalizeAppRoleCode,
  sortAccountsByRoleHierarchy,
} from "@/lib/rbac";

describe("formatRoleAssignmentSuffix", () => {
  it("merges homeroomClasses with WALI_KELAS metadata without duplicates", () => {
    expect(
      formatRoleAssignmentSuffix(
        "WALI_KELAS",
        { role: "WALI_KELAS", kelas: "X-B" },
        ["X-B", "X-D"]
      )
    ).toBe("Kelas X-B, X-D");
  });

  it("falls back cleanly to metadata or homeroomClasses for WALI_KELAS", () => {
    expect(
      formatRoleAssignmentSuffix("WALI_KELAS", undefined, ["XI-A"])
    ).toBe("Kelas XI-A");
    expect(
      formatRoleAssignmentSuffix(
        "WALI_KELAS",
        { role: "WALI_KELAS", kelas: "XII-A" },
        []
      )
    ).toBe("Kelas XII-A");
    expect(formatRoleAssignmentSuffix("WALI_KELAS", undefined, [])).toBeNull();
  });

  it("formats taught subjects concisely for single-role GURU", () => {
    expect(formatRoleAssignmentSuffix("GURU", undefined, [], [])).toBeNull();
    expect(
      formatRoleAssignmentSuffix("GURU", undefined, [], ["Matematika"])
    ).toBe("Matematika");
    expect(
      formatRoleAssignmentSuffix("GURU", undefined, [], [
        "Bahasa Indonesia",
        "Bahasa Inggris",
        "Bahasa Indonesia",
      ])
    ).toBe("Bahasa Indonesia, Bahasa Inggris");
    expect(
      formatRoleAssignmentSuffix("GURU", undefined, [], [
        "Matematika",
        "Fisika",
        "Kimia",
      ])
    ).toBe("3 Mapel");
  });

  it("ignores admin placeholder subject label for GURU", () => {
    expect(
      formatRoleAssignmentSuffix("GURU", undefined, [], [
        "Semua Mapel (Admin)",
      ])
    ).toBeNull();
  });

  it("returns ekskul name for PEMBINA_EKSKUL", () => {
    expect(
      formatRoleAssignmentSuffix("PEMBINA_EKSKUL", {
        role: "PEMBINA_EKSKUL",
        ekskul: "Pramuka",
      })
    ).toBe("Pramuka");
  });
});

describe("Consistent 11-Role Badge Palette", () => {
  it("assigns a unique non-gray light and dark badge color to every AppRole", () => {
    const lightClasses = new Set<string>();
    const darkClasses = new Set<string>();

    for (const role of APP_ROLES) {
      const cfg = ROLE_CONFIGS[role];
      expect(cfg.badgeColor).not.toContain("slate");
      expect(cfg.darkBadgeColor).not.toContain("slate");
      lightClasses.add(cfg.badgeColor);
      darkClasses.add(cfg.darkBadgeColor);
    }

    expect(lightClasses.size).toBe(APP_ROLES.length);
    expect(darkClasses.size).toBe(APP_ROLES.length);
  });

  it("resolves aliases and casing consistently via getRoleBadgeClass", () => {
    expect(normalizeAppRoleCode("super_admin")).toBe("SUPERADMIN");
    expect(normalizeAppRoleCode("wali_kelas")).toBe("WALI_KELAS");
    expect(normalizeAppRoleCode("kepsek")).toBe("KEPALA_SEKOLAH");

    expect(getRoleBadgeClass("super_admin", "light")).toBe(
      ROLE_CONFIGS.SUPERADMIN.badgeColor
    );
    expect(getRoleBadgeClass("KEPALA_SEKOLAH", "dark")).toBe(
      ROLE_CONFIGS.KEPALA_SEKOLAH.darkBadgeColor
    );
    expect(getRoleBadgeClass("guru_bk", "light")).toBe(
      ROLE_CONFIGS.GURU_BK.badgeColor
    );
  });
});

describe("Hierarchical Account Sorting (sortAccountsByRoleHierarchy)", () => {
  it("orders roles strictly as Kepala Sekolah -> Superadmin -> Admin -> Guru -> Guru BK -> Staf -> Siswa (XII -> XI -> X)", () => {
    const unsorted = [
      { name: "Siswa X-B", appRole: "SISWA", studentKelas: "X-B", createdAt: "2026-01-01T00:00:00Z" },
      { name: "Siswa XI-A", appRole: "SISWA", studentKelas: "XI-A", createdAt: "2026-01-01T00:00:00Z" },
      { name: "Siswa XII-B", appRole: "SISWA", studentKelas: "XII-B", createdAt: "2026-01-01T00:00:00Z" },
      { name: "Siswa XII-A", appRole: "SISWA", studentKelas: "XII-A", createdAt: "2026-01-01T00:00:00Z" },
      { name: "Siswa X-A", appRole: "SISWA", studentKelas: "X-A", createdAt: "2026-01-01T00:00:00Z" },
      { name: "Staf Sarpras", appRole: "STAF_SARPRAS", createdAt: "2026-01-01T00:00:00Z" },
      { name: "Staf Perpus", appRole: "STAF_PERPUS", createdAt: "2026-01-01T00:00:00Z" },
      { name: "Guru BK", appRole: "GURU_BK", createdAt: "2026-01-01T00:00:00Z" },
      { name: "Guru Ridwan (Baru)", appRole: "GURU", createdAt: "2026-12-04T10:00:00Z" },
      { name: "Guru Lama", appRole: "GURU", createdAt: "2026-01-01T00:00:00Z" },
      { name: "Admin", appRole: "ADMIN", createdAt: "2026-01-01T00:00:00Z" },
      { name: "Superadmin", appRole: "SUPERADMIN", createdAt: "2026-01-01T00:00:00Z" },
      { name: "Kepala Sekolah", appRole: "KEPALA_SEKOLAH", createdAt: "2026-01-01T00:00:00Z" },
    ];

    const sortedNames = sortAccountsByRoleHierarchy(unsorted).map((u) => u.name);
    expect(sortedNames).toEqual([
      "Kepala Sekolah",
      "Superadmin",
      "Admin",
      "Guru Lama",
      "Guru Ridwan (Baru)",
      "Guru BK",
      "Staf Perpus",
      "Staf Sarpras",
      "Siswa XII-A",
      "Siswa XII-B",
      "Siswa XI-A",
      "Siswa X-A",
      "Siswa X-B",
    ]);
  });

  it("places newly created students at the end of their own class rather than bottom of all classes", () => {
    const students = [
      { name: "Siswa X-A Lama", appRole: "SISWA", studentKelas: "X-A", createdAt: "2026-01-01T00:00:00Z" },
      { name: "Siswa XII-A Baru", appRole: "SISWA", studentKelas: "XII-A", createdAt: "2026-12-04T12:00:00Z" },
      { name: "Siswa XII-A Lama", appRole: "SISWA", studentKelas: "XII-A", createdAt: "2026-01-01T00:00:00Z" },
    ];

    const sortedNames = sortAccountsByRoleHierarchy(students).map((u) => u.name);
    expect(sortedNames).toEqual([
      "Siswa XII-A Lama",
      "Siswa XII-A Baru",
      "Siswa X-A Lama",
    ]);
  });
});
