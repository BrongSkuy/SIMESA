import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { whatsappLogs } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getRequestAuth, getRequestIp } from "@/lib/rbac-server";
import { logActivity } from "@/lib/audit-server";
import { getWhatsappLogsPaginated } from "@/lib/whatsapp-server";

// GET /api/whatsapp/logs — riwayat pengiriman pesan WhatsApp + ringkasan KPI
export async function GET(request: NextRequest) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canViewWhatsapp) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const result = await getWhatsappLogsPaginated({
      page: Number(searchParams.get("page") || "1"),
      limit: Number(searchParams.get("limit") || "15"),
      status: searchParams.get("status") || "all",
      kategori: searchParams.get("kategori") || "all",
      search: searchParams.get("search") || "",
    });
    return NextResponse.json(result);
  } catch (error: unknown) {
    console.error("[GET /api/whatsapp/logs] Error:", error);
    return NextResponse.json(
      { error: "Gagal mengambil riwayat pengiriman WhatsApp." },
      { status: 500 }
    );
  }
}

// DELETE /api/whatsapp/logs?scope=simulation|failed|all — hapus massal riwayat pengiriman
export async function DELETE(request: NextRequest) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canManageWhatsapp) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const scope = (searchParams.get("scope") || "simulation").toLowerCase();
  if (!["simulation", "failed", "all"].includes(scope)) {
    return NextResponse.json(
      { error: "Parameter ruang lingkup penghapusan tidak valid." },
      { status: 400 }
    );
  }

  try {
    let deletedRows: Array<{ id: string }> = [];
    if (scope === "simulation") {
      deletedRows = await db
        .delete(whatsappLogs)
        .where(eq(whatsappLogs.status, "Simulasi"))
        .returning({ id: whatsappLogs.id });
    } else if (scope === "failed") {
      deletedRows = await db
        .delete(whatsappLogs)
        .where(eq(whatsappLogs.status, "Gagal"))
        .returning({ id: whatsappLogs.id });
    } else {
      deletedRows = await db
        .delete(whatsappLogs)
        .returning({ id: whatsappLogs.id });
    }

    const label =
      scope === "simulation"
        ? "riwayat simulasi"
        : scope === "failed"
          ? "riwayat gagal"
          : "seluruh riwayat pengiriman";

    await logActivity({
      userId: authCtx.userId,
      userName: authCtx.session.user.name || "Administrator",
      userRole: authCtx.primaryRole.toLowerCase(),
      action: "DELETE",
      module: "WHATSAPP_BOT",
      targetId: `bulk-${scope}`,
      targetName: `Hapus ${label}`,
      description: `Menghapus ${deletedRows.length} data ${label} notifikasi WhatsApp`,
      details: { scope, deletedCount: deletedRows.length },
      ipAddress: getRequestIp(authCtx.reqHeaders),
    });

    return NextResponse.json({
      success: true,
      scope,
      deletedCount: deletedRows.length,
    });
  } catch (error: unknown) {
    console.error("[DELETE /api/whatsapp/logs] Error:", error);
    return NextResponse.json(
      { error: "Gagal menghapus riwayat pengiriman WhatsApp." },
      { status: 500 }
    );
  }
}
