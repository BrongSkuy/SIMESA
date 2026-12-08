import { NextRequest, NextResponse } from "next/server";
import QRCode from "qrcode";
import { db } from "@/db";
import { whatsappAuthState, whatsappSessionStatus } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getRequestAuth, getRequestIp } from "@/lib/rbac-server";
import { parseJsonBody, whatsappSessionPostSchema } from "@/lib/api-validation";
import { logActivity } from "@/lib/audit-server";
import {
  getOrInitWhatsappSessionStatus,
  getOrInitWhatsappSettings,
} from "@/lib/whatsapp-server";
import { normalizeIndonesiaPhone } from "@/lib/whatsapp";

const HEARTBEAT_ONLINE_WINDOW_MS = 45_000;

// GET /api/whatsapp/session — cek status koneksi perangkat & ambil QR/Pairing Code
export async function GET() {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canViewWhatsapp) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const canManage = authCtx.access.canManageWhatsapp;
    const sessionRow = await getOrInitWhatsappSessionStatus();
    let qrDataUrl: string | null = null;
    if (canManage && sessionRow.status === "QR_READY" && sessionRow.qrCodeData) {
      try {
        qrDataUrl = await QRCode.toDataURL(sessionRow.qrCodeData, {
          width: 260,
          margin: 2,
          color: { dark: "#0F172A", light: "#FFFFFF" },
        });
      } catch {
        qrDataUrl = null;
      }
    }

    const lastHeartbeatMs = sessionRow.lastHeartbeatAt
      ? Date.parse(sessionRow.lastHeartbeatAt)
      : NaN;
    const isWorkerOnline =
      Number.isFinite(lastHeartbeatMs) &&
      Date.now() - lastHeartbeatMs <= HEARTBEAT_ONLINE_WINDOW_MS;

    return NextResponse.json({
      status: sessionRow.status,
      qrDataUrl: canManage ? qrDataUrl : null,
      pairingCode: canManage ? sessionRow.pairingCode || null : null,
      connectedPhone: sessionRow.connectedPhone || null,
      requestedAction: sessionRow.requestedAction,
      requestedPhone: canManage ? sessionRow.requestedPhone || null : null,
      lastError: sessionRow.lastError || null,
      lastHeartbeatAt: sessionRow.lastHeartbeatAt || null,
      isWorkerOnline,
      updatedAt: sessionRow.updatedAt,
    });
  } catch (error: unknown) {
    console.error("[GET /api/whatsapp/session] Error:", error);
    return NextResponse.json(
      { error: "Gagal memeriksa status perangkat WhatsApp." },
      { status: 500 }
    );
  }
}

// POST /api/whatsapp/session — kirim perintah tautan QR, Pairing Code, atau putus koneksi
export async function POST(request: NextRequest) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canManageWhatsapp) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const parsed = await parseJsonBody(request, whatsappSessionPostSchema);
  if (!parsed.success) return parsed.response;
  const { action, phone } = parsed.data;

  try {
    await getOrInitWhatsappSessionStatus();
    const settings = await getOrInitWhatsappSettings();
    const nowIso = new Date().toISOString();

    if (action === "disconnect") {
      await db.transaction(async (tx) => {
        await tx.delete(whatsappAuthState);
        await tx
          .update(whatsappSessionStatus)
          .set({
            status: "DISCONNECTED",
            qrCodeData: null,
            pairingCode: null,
            connectedPhone: null,
            requestedAction: "DISCONNECT",
            requestedPhone: null,
            lastError: null,
            updatedAt: nowIso,
          })
          .where(eq(whatsappSessionStatus.id, "default"));
      });

      await logActivity({
        userId: authCtx.userId,
        userName: authCtx.session.user.name || "Administrator",
        userRole: authCtx.primaryRole.toLowerCase(),
        action: "UPDATE",
        module: "WHATSAPP_BOT",
        targetId: "whatsapp_session",
        targetName: "Perangkat WhatsApp Pengirim",
        description: "Memutuskan tautan perangkat WhatsApp pengirim sistem",
        ipAddress: getRequestIp(authCtx.reqHeaders),
      });

      return NextResponse.json({
        success: true,
        message: "Perangkat WhatsApp berhasil diputuskan.",
      });
    }

    const targetPhone = normalizeIndonesiaPhone(phone || settings.senderPhone);
    if (action === "connect_pairing" && !targetPhone) {
      return NextResponse.json(
        {
          error:
            "Nomor WhatsApp pengirim tidak valid. Gunakan format Indonesia seperti 6285882689121.",
        },
        { status: 400 }
      );
    }

    const requestedAction =
      action === "connect_pairing" ? "CONNECT_PAIRING" : "CONNECT_QR";

    await db
      .update(whatsappSessionStatus)
      .set({
        status: "CONNECTING",
        qrCodeData: null,
        pairingCode: null,
        requestedAction,
        requestedPhone: targetPhone,
        lastError: null,
        updatedAt: nowIso,
      })
      .where(eq(whatsappSessionStatus.id, "default"));

    await logActivity({
      userId: authCtx.userId,
      userName: authCtx.session.user.name || "Administrator",
      userRole: authCtx.primaryRole.toLowerCase(),
      action: "UPDATE",
      module: "WHATSAPP_BOT",
      targetId: "whatsapp_session",
      targetName: targetPhone || settings.senderPhone,
      description:
        action === "connect_pairing"
          ? `Meminta kode tautan perangkat WhatsApp untuk nomor ${targetPhone}`
          : "Meminta kode QR penautan perangkat WhatsApp pengirim",
      ipAddress: getRequestIp(authCtx.reqHeaders),
    });

    return NextResponse.json({
      success: true,
      requestedAction,
      message:
        action === "connect_pairing"
          ? "Permintaan kode tautan dikirim. Tunggu beberapa detik hingga kode muncul."
          : "Permintaan kode QR dikirim. Tunggu beberapa detik hingga kode QR muncul.",
    });
  } catch (error: unknown) {
    console.error("[POST /api/whatsapp/session] Error:", error);
    return NextResponse.json(
      { error: "Gagal mengirim perintah koneksi WhatsApp." },
      { status: 500 }
    );
  }
}
