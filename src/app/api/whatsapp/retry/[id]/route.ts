import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { whatsappLogs } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getRequestAuth, getRequestIp } from "@/lib/rbac-server";
import { logActivity } from "@/lib/audit-server";
import {
  getOrInitWhatsappSettings,
  publishWhatsappQueueJob,
} from "@/lib/whatsapp-server";

// POST /api/whatsapp/retry/[id] — kirim ulang pesan WhatsApp yang berstatus Gagal
export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canManageWhatsapp) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;

  try {
    const [existing] = await db
      .select()
      .from(whatsappLogs)
      .where(eq(whatsappLogs.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: "Data riwayat pesan tidak ditemukan" },
        { status: 404 }
      );
    }

    const settings = await getOrInitWhatsappSettings();
    if (existing.retryCount >= settings.retryLimit) {
      return NextResponse.json(
        {
          error: `Batas maksimal kirim ulang (${settings.retryLimit} kali) telah tercapai.`,
        },
        { status: 400 }
      );
    }

    const isSimulation = settings.providerMode === "SIMULATION";
    const nowIso = new Date().toISOString();

    const [updated] = await db
      .update(whatsappLogs)
      .set({
        status: isSimulation ? "Simulasi" : "Antrean",
        retryCount: existing.retryCount + 1,
        providerResponse: isSimulation
          ? "Kirim ulang tercatat dalam mode simulasi aman"
          : "Masuk antrean kirim ulang",
        sentAt: isSimulation ? nowIso : null,
      })
      .where(eq(whatsappLogs.id, id))
      .returning();

    if (!isSimulation) {
      await publishWhatsappQueueJob({
        kind: "SEND_LOGS",
        logIds: [updated.id],
      });
    }

    await logActivity({
      userId: authCtx.userId,
      userName: authCtx.session.user.name || "Administrator",
      userRole: authCtx.primaryRole.toLowerCase(),
      action: "UPDATE",
      module: "WHATSAPP_BOT",
      targetId: updated.id,
      targetName: `${updated.recipientName} (${updated.recipientPhone})`,
      description: `Mengirim ulang pesan WhatsApp ke ${updated.recipientName} (${updated.recipientPhone})`,
      ipAddress: getRequestIp(authCtx.reqHeaders),
    });

    return NextResponse.json({ success: true, log: updated });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Gagal memproses kirim ulang";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
