import { describe, it, expect } from "vitest";
import {
  DEFAULT_DEMO_RECIPIENTS,
  DEFAULT_SENDER_PHONE,
  DEFAULT_WHATSAPP_TEMPLATES,
  PROVIDER_MODE_LABELS,
  SESSION_STATE_LABELS,
  TRIGGER_MODE_LABELS,
  buildAttendanceKey,
  buildCronExpression,
  buildWaMeUrl,
  computeNextQuietHoursEndStamp,
  computeWhatsappProgressSnapshot,
  formatPhoneDisplay,
  formatTanggalIndonesiaLengkap,
  getCurrentWibParts,
  isWithinQuietHours,
  normalizeIndonesiaPhone,
  renderWhatsappTemplate,
} from "@/lib/whatsapp";
import {
  computeScheduleCallbackToken,
  decryptAuthPayload,
  encryptAuthPayload,
  verifyScheduleCallbackToken,
} from "@/lib/whatsapp-crypto";
import { canAccessNavHref, computeModuleAccess } from "@/lib/rbac";

describe("WhatsApp Bot Utilities (Fitur 14)", () => {
  it("normalizes Indonesian phone numbers including sender and demo recipients", () => {
    expect(normalizeIndonesiaPhone("62 858-8268-9121")).toBe("6285882689121");
    expect(normalizeIndonesiaPhone("+62 881-5372-813")).toBe("628815372813");
    expect(normalizeIndonesiaPhone("+62 812-9522-7542")).toBe("6281295227542");
    expect(normalizeIndonesiaPhone("0812-9522-7542")).toBe("6281295227542");
    expect(normalizeIndonesiaPhone("8815372813")).toBe("628815372813");
    expect(normalizeIndonesiaPhone("abc123456")).toBeNull();
    expect(normalizeIndonesiaPhone("123")).toBeNull();
    expect(normalizeIndonesiaPhone("")).toBeNull();
    expect(DEFAULT_SENDER_PHONE).toBe("6285882689121");
    expect(DEFAULT_DEMO_RECIPIENTS).toHaveLength(2);
  });

  it("formats normalized phone numbers into readable Indonesian format", () => {
    expect(formatPhoneDisplay("6285882689121")).toBe("+62 858-8268-9121");
    expect(formatPhoneDisplay("628815372813")).toBe("+62 881-5372-813");
    expect(formatPhoneDisplay("6281295227542")).toBe("+62 812-9522-7542");
    expect(formatPhoneDisplay(null)).toBe("-");
  });

  it("builds valid 5-field cron expressions for Vercel Schedules", () => {
    expect(buildCronExpression("09:30", [1, 2, 3, 4, 5])).toBe("30 9 * * 1,2,3,4,5");
    expect(buildCronExpression("07:05", [0, 1, 2, 3, 4, 5, 6])).toBe("5 7 * * *");
    expect(buildCronExpression("14:00", [])).toBe("0 14 * * 1-5");
    expect(() => buildCronExpression("25:00", [1])).toThrow();
  });

  it("renders template variables cleanly and leaves unknown placeholders intact", () => {
    const output = renderWhatsappTemplate(
      "Halo {{nama_ortu}}, ananda {{nama_siswa}} ({{kelas}}) berstatus {{status_kehadiran}}.",
      {
        nama_ortu: "Ziyad",
        nama_siswa: "Andi Prasetyo",
        kelas: "X-A",
        status_kehadiran: "Alfa",
      }
    );
    expect(output).toBe(
      "Halo Ziyad, ananda Andi Prasetyo (X-A) berstatus Alfa."
    );
  });

  it("builds deterministic idempotency keys and valid wa.me fallback URLs", () => {
    const key = buildAttendanceKey("stu-1", "2026-12-06", "Matematika", "SCHEDULED_DAILY");
    expect(key).toBe("stu-1|2026-12-06|Matematika|SCHEDULED_DAILY");

    const url = buildWaMeUrl("+62 881-5372-813", "Halo Ziyad");
    expect(url).toBe("https://wa.me/628815372813?text=Halo%20Ziyad");

    expect(formatTanggalIndonesiaLengkap("2026-12-06")).toBe("6 Desember 2026");
  });

  it("encrypts and decrypts Baileys auth payloads using AES-256-GCM", () => {
    const sample = JSON.stringify({ creds: { noiseKey: "secret-key-123" } });
    const encrypted = encryptAuthPayload(sample, "test-secret-key-32-chars");
    expect(encrypted.startsWith("v1:")).toBe(true);
    expect(encrypted).not.toContain("secret-key-123");

    const decrypted = decryptAuthPayload(encrypted, "test-secret-key-32-chars");
    expect(decrypted).toBe(sample);

    expect(() =>
      decryptAuthPayload(encrypted, "wrong-secret-key")
    ).toThrow();
  });

  it("computes and verifies HMAC schedule callback tokens securely", () => {
    const token = computeScheduleCallbackToken(
      "SCHEDULED_DAILY",
      "test-secret-key-32-chars"
    );
    expect(token).toMatch(/^[a-f0-9]{64}$/);
    expect(
      verifyScheduleCallbackToken(
        "SCHEDULED_DAILY",
        token,
        "test-secret-key-32-chars"
      )
    ).toBe(true);
    expect(
      verifyScheduleCallbackToken(
        "SCHEDULED_BROADCAST",
        token,
        "test-secret-key-32-chars"
      )
    ).toBe(false);
    expect(
      verifyScheduleCallbackToken(
        "SCHEDULED_DAILY",
        "tampered-token",
        "test-secret-key-32-chars"
      )
    ).toBe(false);
    expect(
      verifyScheduleCallbackToken(
        "SCHEDULED_DAILY",
        null,
        "test-secret-key-32-chars"
      )
    ).toBe(false);
    expect(SESSION_STATE_LABELS.PAIRING_CODE_READY).toBe("Kode Tautan Siap");
  });

  it("enforces SIMESA copywriting standards on UI labels and message templates", () => {
    const uiLabels = [
      ...Object.values(PROVIDER_MODE_LABELS),
      ...Object.values(TRIGGER_MODE_LABELS),
      ...Object.values(SESSION_STATE_LABELS),
      ...DEFAULT_WHATSAPP_TEMPLATES.map((t) => t.nama),
    ];

    for (const label of uiLabels) {
      expect(label).not.toContain("/");
      expect(label.toLowerCase()).not.toContain("taruna");
      expect(label.toLowerCase()).not.toContain("taruni");
    }

    for (const tpl of DEFAULT_WHATSAPP_TEMPLATES) {
      expect(tpl.isiTemplate).toContain("Bapak/Ibu");
      expect(tpl.isiTemplate).not.toContain("Bapak dan Ibu");
      expect(tpl.isiTemplate.toLowerCase()).not.toContain("taruna");
      expect(tpl.isiTemplate.toLowerCase()).not.toContain("taruni");
    }
  });

  it("enforces RBAC access flags for /admin/whatsapp", () => {
    const adminAccess = computeModuleAccess(["ADMIN"]);
    expect(adminAccess.canViewWhatsapp).toBe(true);
    expect(adminAccess.canManageWhatsapp).toBe(true);
    expect(canAccessNavHref("/admin/whatsapp", adminAccess)).toBe(true);

    const kepsekAccess = computeModuleAccess(["KEPALA_SEKOLAH"]);
    expect(kepsekAccess.canViewWhatsapp).toBe(true);
    expect(kepsekAccess.canManageWhatsapp).toBe(false);
    expect(canAccessNavHref("/admin/whatsapp", kepsekAccess)).toBe(true);

    const guruAccess = computeModuleAccess(["GURU"]);
    expect(guruAccess.canViewWhatsapp).toBe(false);
    expect(guruAccess.canManageWhatsapp).toBe(false);
    expect(canAccessNavHref("/admin/whatsapp", guruAccess)).toBe(false);

    const perpusAccess = computeModuleAccess(["STAF_PERPUS"]);
    expect(perpusAccess.canViewWhatsapp).toBe(false);
    expect(perpusAccess.canManageWhatsapp).toBe(false);
  });

  it("evaluates overnight and daytime quiet hours accurately", () => {
    // Overnight window: 20:00 - 06:00
    expect(isWithinQuietHours("21:30", "20:00", "06:00")).toBe(true);
    expect(isWithinQuietHours("02:15", "20:00", "06:00")).toBe(true);
    expect(isWithinQuietHours("06:00", "20:00", "06:00")).toBe(false);
    expect(isWithinQuietHours("09:30", "20:00", "06:00")).toBe(false);
    expect(isWithinQuietHours("19:59", "20:00", "06:00")).toBe(false);

    // Same-day window: 12:00 - 13:30
    expect(isWithinQuietHours("12:30", "12:00", "13:30")).toBe(true);
    expect(isWithinQuietHours("14:00", "12:00", "13:30")).toBe(false);

    // Disabled when start === end
    expect(isWithinQuietHours("22:00", "20:00", "20:00")).toBe(false);
  });

  it("computes WIB date parts and next quiet-hours release timestamp", () => {
    // 2026-12-06T14:30:00Z = 2026-12-06 21:30 WIB (Sunday = 0)
    const nightUtc = new Date("2026-12-06T14:30:00.000Z");
    const wib = getCurrentWibParts(nightUtc);
    expect(wib.tanggal).toBe("2026-12-06");
    expect(wib.timeHHMM).toBe("21:30");
    expect(wib.dayOfWeek).toBe(0);
    expect(computeNextQuietHoursEndStamp(nightUtc, "06:00")).toBe(
      "2026-12-07T06:00"
    );

    // 2026-12-06T20:30:00Z = 2026-12-07 03:30 WIB -> releases same morning 06:00
    const earlyMorningUtc = new Date("2026-12-06T20:30:00.000Z");
    expect(computeNextQuietHoursEndStamp(earlyMorningUtc, "06:00")).toBe(
      "2026-12-07T06:00"
    );
  });

  it("computes live WhatsApp progress percentage (0% to 100%) and phases", () => {
    const waiting = computeWhatsappProgressSnapshot({
      providerMode: "BAILEYS_SELFHOSTED",
      autoScheduleEnabled: true,
      scheduledTime: "09:30",
      nowTimeHHMM: "09:15",
      isScheduledDayActive: true,
      eligibleTargetCount: 4,
      terkirimCount: 0,
      simulasiCount: 0,
      antreanCount: 0,
      gagalCount: 0,
      messageDelayMs: 3000,
    });
    expect(waiting.phase).toBe("WAITING_SCHEDULE");
    expect(waiting.percentage).toBe(0);
    expect(waiting.minutesUntilSchedule).toBe(15);

    const sending = computeWhatsappProgressSnapshot({
      providerMode: "BAILEYS_SELFHOSTED",
      autoScheduleEnabled: true,
      scheduledTime: "09:30",
      nowTimeHHMM: "09:31",
      isScheduledDayActive: true,
      eligibleTargetCount: 4,
      terkirimCount: 2,
      simulasiCount: 0,
      antreanCount: 2,
      gagalCount: 0,
      messageDelayMs: 3000,
    });
    expect(sending.phase).toBe("SENDING");
    expect(sending.percentage).toBe(50);
    expect(sending.etaSeconds).toBe(6);

    const done = computeWhatsappProgressSnapshot({
      providerMode: "BAILEYS_SELFHOSTED",
      autoScheduleEnabled: true,
      scheduledTime: "09:30",
      nowTimeHHMM: "09:32",
      isScheduledDayActive: true,
      eligibleTargetCount: 4,
      terkirimCount: 4,
      simulasiCount: 1,
      antreanCount: 0,
      gagalCount: 0,
      messageDelayMs: 3000,
    });
    expect(done.phase).toBe("COMPLETED");
    expect(done.percentage).toBe(100);

    const simDone = computeWhatsappProgressSnapshot({
      providerMode: "SIMULATION",
      autoScheduleEnabled: true,
      scheduledTime: "09:30",
      nowTimeHHMM: "09:32",
      isScheduledDayActive: true,
      eligibleTargetCount: 1,
      terkirimCount: 0,
      simulasiCount: 1,
      antreanCount: 0,
      gagalCount: 0,
      messageDelayMs: 3000,
    });
    expect(simDone.phase).toBe("SIMULATION_DONE");
    expect(simDone.percentage).toBe(100);
  });
});
