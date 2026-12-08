import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { whatsappSettings } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getRequestAuth, getRequestIp } from "@/lib/rbac-server";
import { parseJsonBody, whatsappSettingsPutSchema } from "@/lib/api-validation";
import { logActivity } from "@/lib/audit-server";
import {
  getOrInitWhatsappSettings,
  syncVercelDynamicSchedule,
} from "@/lib/whatsapp-server";
import {
  DEFAULT_TIMEZONE,
  normalizeIndonesiaPhone,
  parseJsonNumberArray,
  parseJsonStringArray,
  WHATSAPP_ATTENDANCE_STATUSES,
  type WhatsappAttendanceStatus,
} from "@/lib/whatsapp";

function formatSettingsResponse(row: Awaited<ReturnType<typeof getOrInitWhatsappSettings>>) {
  return {
    ...row,
    scheduledDaysList: parseJsonNumberArray(row.scheduledDays, [1, 2, 3, 4, 5]),
    notifyStatusesList: parseJsonStringArray<WhatsappAttendanceStatus>(
      row.notifyStatuses,
      WHATSAPP_ATTENDANCE_STATUSES,
      ["Alfa"]
    ),
  };
}

// GET /api/whatsapp/settings — ambil konfigurasi pengirim & jadwal otomatis
export async function GET() {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canViewWhatsapp) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const settings = await getOrInitWhatsappSettings();
    return NextResponse.json(formatSettingsResponse(settings));
  } catch (error: unknown) {
    console.error("[GET /api/whatsapp/settings] Error:", error);
    return NextResponse.json(
      { error: "Gagal mengambil pengaturan WhatsApp." },
      { status: 500 }
    );
  }
}

// PUT /api/whatsapp/settings — simpan pengirim, mode kirim, jadwal WIB & sinkronkan jadwal server
export async function PUT(request: NextRequest) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canManageWhatsapp) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const parsed = await parseJsonBody(request, whatsappSettingsPutSchema);
  if (!parsed.success) return parsed.response;
  const data = parsed.data;

  const normalizedSender = normalizeIndonesiaPhone(data.senderPhone);
  if (!normalizedSender) {
    return NextResponse.json(
      {
        error:
          "Format nomor WhatsApp pengirim tidak valid. Gunakan format Indonesia seperti 6285882689121.",
      },
      { status: 400 }
    );
  }

  const resolvedTimezone = data.timezone || DEFAULT_TIMEZONE;
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: resolvedTimezone });
  } catch {
    return NextResponse.json(
      {
        error: "Zona waktu tidak valid. Gunakan nama zona waktu IANA yang valid.",
      },
      { status: 400 }
    );
  }

  try {
    await getOrInitWhatsappSettings();
    const nowIso = new Date().toISOString();
    const uniqueDays = Array.from(new Set(data.scheduledDays)).sort(
      (a, b) => a - b
    );
    const uniqueStatuses = Array.from(new Set(data.notifyStatuses));

    const [updated] = await db
      .update(whatsappSettings)
      .set({
        senderName: data.senderName,
        senderPhone: normalizedSender,
        providerMode: data.providerMode,
        triggerMode: data.triggerMode,
        autoScheduleEnabled: data.autoScheduleEnabled,
        scheduledTime: data.scheduledTime,
        scheduledDays: JSON.stringify(uniqueDays),
        timezone: resolvedTimezone,
        notifyStatuses: JSON.stringify(uniqueStatuses),
        activeTemplateKode: data.activeTemplateKode,
        ...(data.messageDelayMs !== undefined
          ? { messageDelayMs: data.messageDelayMs }
          : {}),
        ...(data.quietHoursStart ? { quietHoursStart: data.quietHoursStart } : {}),
        ...(data.quietHoursEnd ? { quietHoursEnd: data.quietHoursEnd } : {}),
        ...(data.retryLimit !== undefined ? { retryLimit: data.retryLimit } : {}),
        updatedBy: authCtx.userId,
        updatedAt: nowIso,
      })
      .where(eq(whatsappSettings.id, "default"))
      .returning();

    const syncResult = await syncVercelDynamicSchedule(updated);
    const latest = await getOrInitWhatsappSettings();

    await logActivity({
      userId: authCtx.userId,
      userName: authCtx.session.user.name || "Administrator",
      userRole: authCtx.primaryRole.toLowerCase(),
      action: "UPDATE",
      module: "WHATSAPP_BOT",
      targetId: "whatsapp_settings",
      targetName: normalizedSender,
      description: `Memperbarui pengaturan pengirim (${normalizedSender}) dan jadwal otomatis WhatsApp (${data.scheduledTime} WIB)`,
      details: {
        providerMode: data.providerMode,
        triggerMode: data.triggerMode,
        autoScheduleEnabled: data.autoScheduleEnabled,
        scheduledTime: data.scheduledTime,
        scheduledDays: uniqueDays,
        notifyStatuses: uniqueStatuses,
        synced: syncResult.synced,
      },
      ipAddress: getRequestIp(authCtx.reqHeaders),
    });

    return NextResponse.json({
      success: true,
      settings: formatSettingsResponse(latest),
      scheduleSync: syncResult,
    });
  } catch (error: unknown) {
    console.error("[PUT /api/whatsapp/settings] Error:", error);
    return NextResponse.json(
      { error: "Gagal menyimpan pengaturan WhatsApp." },
      { status: 500 }
    );
  }
}
