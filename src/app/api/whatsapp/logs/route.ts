import { NextRequest, NextResponse } from "next/server";
import { getRequestAuth } from "@/lib/rbac-server";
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
    const message =
      error instanceof Error
        ? error.message
        : "Gagal mengambil riwayat pengiriman WhatsApp";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
