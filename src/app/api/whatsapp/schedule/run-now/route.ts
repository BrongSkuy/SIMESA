import { NextRequest, NextResponse } from "next/server";
import { getRequestAuth, getRequestIp } from "@/lib/rbac-server";
import { logActivity } from "@/lib/audit-server";
import { dispatchDailyAttendanceNotifications } from "@/lib/whatsapp-server";
import { getTodayWIB } from "@/lib/utils";

// POST /api/whatsapp/schedule/run-now — jalankan pengiriman jadwal harian sekarang secara manual
export async function POST(request: NextRequest) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canManageWhatsapp) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    let targetDate = getTodayWIB();
    try {
      const body = await request.json();
      if (
        body &&
        typeof body.tanggal === "string" &&
        /^\d{4}-\d{2}-\d{2}$/.test(body.tanggal.trim())
      ) {
        targetDate = body.tanggal.trim();
      }
    } catch {
      // Body kosong diperbolehkan, default hari ini WIB
    }

    const summary = await dispatchDailyAttendanceNotifications({
      tanggal: targetDate,
      triggerMode: "SCHEDULED_DAILY",
      executionId: `manual-${Date.now()}`,
      triggeredByUserId: authCtx.userId,
    });

    await logActivity({
      userId: authCtx.userId,
      userName: authCtx.session.user.name || "Administrator",
      userRole: authCtx.primaryRole.toLowerCase(),
      action: "CREATE",
      module: "WHATSAPP_BOT",
      targetId: targetDate,
      targetName: `Jadwal Harian ${targetDate}`,
      description: `Menjalankan pengiriman notifikasi kehadiran terjadwal untuk tanggal ${targetDate} (${summary.simulated + summary.queued} diproses)`,
      details: { ...summary, tanggal: targetDate },
      ipAddress: getRequestIp(authCtx.reqHeaders),
    });

    return NextResponse.json({
      success: true,
      tanggal: targetDate,
      summary,
    });
  } catch (error: unknown) {
    console.error("[POST /api/whatsapp/schedule/run-now] Error:", error);
    return NextResponse.json(
      { error: "Gagal menjalankan pengiriman jadwal otomatis." },
      { status: 500 }
    );
  }
}
