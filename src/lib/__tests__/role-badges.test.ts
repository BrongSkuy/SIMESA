import { describe, expect, it } from "vitest";
import { formatRoleAssignmentSuffix } from "@/components/shared/role-badges-strip";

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
