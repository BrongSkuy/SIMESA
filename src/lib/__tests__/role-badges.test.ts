import { describe, expect, it } from "vitest";
import { formatRoleAssignmentSuffix } from "@/components/shared/role-badges-strip";
import {
  APP_ROLES,
  ROLE_CONFIGS,
  getRoleBadgeClass,
  normalizeAppRoleCode,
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
