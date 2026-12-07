import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { whatsappLogs } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getRequestAuth, getRequestIp } from "@/lib/rbac-server";
import { logActivity } from "@/lib/audit-server";

// DELETE /api/whatsapp/logs/[id] — hapus satu baris riwayat pengiriman WhatsApp
export async function DELETE(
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
    const [deleted] = await db
      .delete(whatsappLogs)
      .where(eq(whatsappLogs.id, id))
      .returning();

    if (!deleted) {
      return NextResponse.json(
        { error: "Data riwayat pengiriman tidak ditemukan." },
        { status: 404 }
      );
    }

    await logActivity({
      userId: authCtx.userId,
      userName: authCtx.session.user.name || "Administrator",
      userRole: authCtx.primaryRole.toLowerCase(),
      action: "DELETE",
      module: "WHATSAPP_BOT",
      targetId: deleted.id,
      targetName: `${deleted.recipientName} (${deleted.recipientPhone})`,
      description: `Menghapus 1 riwayat pesan WhatsApp untuk ${deleted.recipientName} (${deleted.status})`,
      ipAddress: getRequestIp(authCtx.reqHeaders),
    });

    return NextResponse.json({ success: true, id: deleted.id });
  } catch (error: unknown) {
    console.error("[DELETE /api/whatsapp/logs/[id]] Error:", error);
    return NextResponse.json(
      { error: "Gagal menghapus riwayat pengiriman WhatsApp." },
      { status: 500 }
    );
  }
}
