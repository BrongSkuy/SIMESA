import { describe, it, expect } from "vitest";
import {
  PARENT_ACK_TYPE_LABELS,
  buildDailyAttendanceTrend,
  buildParentAlerts,
  buildParentAttendanceAckKey,
  computeTodayAttendanceStatus,
  filterPublicCounselingForParents,
} from "@/lib/parent-monitoring";
import { parentAcknowledgePostSchema } from "@/lib/api-validation";

describe("Parent Monitoring Utilities & Privacy Rules (Fitur 13)", () => {
  it("strictly filters out Rahasia and Pribadi dan Sosial counseling sessions", () => {
    const sessions = [
      { id: "1", tingkatKerahasiaan: "Umum", kategori: "Akademik dan Belajar" },
      { id: "2", tingkatKerahasiaan: "Rahasia", kategori: "Pribadi dan Sosial" },
      { id: "3", tingkatKerahasiaan: null, kategori: "Kedisiplinan dan Sikap" },
      { id: "4", tingkatKerahasiaan: "Umum", kategori: "Karir dan Masa Depan" },
      { id: "5", tingkatKerahasiaan: "Umum", kategori: "Pribadi dan Sosial" },
    ];

    const visible = filterPublicCounselingForParents(sessions);
    expect(visible.map((s) => s.id)).toEqual(["1", "4"]);
    expect(visible.some((s) => s.tingkatKerahasiaan === "Rahasia")).toBe(false);
    expect(visible.some((s) => s.kategori === "Pribadi dan Sosial")).toBe(false);
  });

  it("builds deterministic stable attendance acknowledgement keys across re-saves", () => {
    expect(buildParentAttendanceAckKey("2025/2026-Genap", "2026-12-07", "Matematika")).toBe(
      "2025/2026-Genap|2026-12-07|Matematika"
    );
    expect(buildParentAttendanceAckKey("2025/2026-Genap", "2026-12-07T08:00:00Z", null)).toBe(
      "2025/2026-Genap|2026-12-07|Umum"
    );
  });

  it("computes today attendance status with Alfa > Sakit > Izin > Hadir priority", () => {
    expect(computeTodayAttendanceStatus([])).toBe("Belum Tercatat");
    expect(
      computeTodayAttendanceStatus([{ status: "Hadir" }, { status: "Hadir" }])
    ).toBe("Hadir");
    expect(
      computeTodayAttendanceStatus([{ status: "Hadir" }, { status: "Izin" }])
    ).toBe("Izin");
    expect(
      computeTodayAttendanceStatus([{ status: "Izin" }, { status: "Sakit" }])
    ).toBe("Sakit");
    expect(
      computeTodayAttendanceStatus([
        { status: "Hadir" },
        { status: "Sakit" },
        { status: "Alfa" },
      ])
    ).toBe("Alfa");
  });

  it("builds chronological daily attendance trend with percentage", () => {
    const trend = buildDailyAttendanceTrend([
      { tanggal: "2026-12-06", status: "Hadir" },
      { tanggal: "2026-12-06", status: "Alfa" },
      { tanggal: "2026-12-05", status: "Hadir" },
      { tanggal: "2026-12-05", status: "Hadir" },
    ]);

    expect(trend).toHaveLength(2);
    expect(trend[0]).toMatchObject({
      tanggal: "2026-12-05",
      label: "05-12",
      hadir: 2,
      alfa: 0,
      persentase: 100,
    });
    expect(trend[1]).toMatchObject({
      tanggal: "2026-12-06",
      label: "06-12",
      hadir: 1,
      alfa: 1,
      persentase: 50,
    });
  });

  it("generates accurate parent quick alerts for SP, Alfa, KKM, and missing WA", () => {
    const alerts = buildParentAlerts({
      statusHariIni: "Alfa",
      totalAlfa: 2,
      jumlahPerluPendampingan: 1,
      totalPoinAktif: 50,
      jumlahSpAktif: 1,
      hasParentWhatsapp: false,
    });

    expect(alerts.map((a) => a.id)).toEqual([
      "alert-sp",
      "alert-alfa-today",
      "alert-kkm",
      "alert-no-wa",
    ]);

    const cleanAlerts = buildParentAlerts({
      statusHariIni: "Hadir",
      totalAlfa: 0,
      jumlahPerluPendampingan: 0,
      totalPoinAktif: 0,
      jumlahSpAktif: 0,
      hasParentWhatsapp: true,
    });
    expect(cleanAlerts).toHaveLength(0);
  });

  it("validates parent acknowledgement payload with Zod schema", () => {
    const ok = parentAcknowledgePostSchema.safeParse({
      referenceType: "ABSENSI_ALFA",
      referenceId: "att-123",
      acknowledgedByName: "Ziyad",
      catatanOrangTua: "Ananda sedang sakit flu",
    });
    expect(ok.success).toBe(true);

    const invalidType = parentAcknowledgePostSchema.safeParse({
      referenceType: "UNKNOWN",
      referenceId: "att-123",
      acknowledgedByName: "Ziyad",
    });
    expect(invalidType.success).toBe(false);
  });

  it("enforces SIMESA copywriting standards (no slash, em-dash, or taruna/taruni)", () => {
    const alerts = buildParentAlerts({
      statusHariIni: "Alfa",
      totalAlfa: 1,
      jumlahPerluPendampingan: 2,
      totalPoinAktif: 30,
      jumlahSpAktif: 1,
      hasParentWhatsapp: false,
    });
    const texts = [
      ...Object.values(PARENT_ACK_TYPE_LABELS),
      ...alerts.map((a) => `${a.title} ${a.description}`),
    ];

    for (const t of texts) {
      expect(t).not.toContain("/");
      expect(t).not.toContain("—");
      expect(t.toLowerCase()).not.toContain("taruna");
      expect(t.toLowerCase()).not.toContain("taruni");
    }
  });
});
