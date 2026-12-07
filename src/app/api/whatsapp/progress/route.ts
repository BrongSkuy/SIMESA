import { NextResponse } from "next/server";
import { getRequestAuth } from "@/lib/rbac-server";
import { getWhatsappTodayProgress } from "@/lib/whatsapp-server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

// GET /api/whatsapp/progress — status dan persentase progres pengiriman WhatsApp hari ini (0% hingga 100%)
export async function GET() {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canViewWhatsapp) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const progress = await getWhatsappTodayProgress();
    return NextResponse.json(progress);
  } catch (error: unknown) {
    console.error("[GET /api/whatsapp/progress] Error:", error);
    return NextResponse.json(
      { error: "Gagal mengambil progres pengiriman WhatsApp hari ini." },
      { status: 500 }
    );
  }
}
