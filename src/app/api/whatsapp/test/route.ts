import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { students } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getRequestAuth, getRequestIp } from "@/lib/rbac-server";
import { parseJsonBody, whatsappTestPostSchema } from "@/lib/api-validation";
import { logActivity } from "@/lib/audit-server";
import {
  getOrInitWhatsappTemplates,
  sendManualOrBroadcastWhatsapp,
} from "@/lib/whatsapp-server";
import { normalizeIndonesiaPhone } from "@/lib/whatsapp";

// POST /api/whatsapp/test — kirim pesan uji cepat ke penerima terdaftar atau nomor manual
export async function POST(request: NextRequest) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canManageWhatsapp) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const parsed = await parseJsonBody(request, whatsappTestPostSchema);
  if (!parsed.success) return parsed.response;
  const { studentId, recipientName, recipientPhone, templateKode, customMessage } =
    parsed.data;

  try {
    let targetStudent: typeof students.$inferSelect | null = null;
    if (studentId) {
      const [row] = await db
        .select()
        .from(students)
        .where(eq(students.id, studentId))
        .limit(1);
      targetStudent = row || null;
    }

    const rawPhone = recipientPhone || targetStudent?.noWaOrtu || "";
    const normalizedPhone = normalizeIndonesiaPhone(rawPhone);
    if (!normalizedPhone) {
      return NextResponse.json(
        {
          error:
            "Nomor tujuan uji kirim tidak valid. Pilih penerima yang memiliki nomor atau masukkan nomor WhatsApp Indonesia.",
        },
        { status: 400 }
      );
    }

    const templates = await getOrInitWhatsappTemplates();
    const chosenTpl =
      templates.find((t) => t.kode === templateKode) ||
      templates.find((t) => t.kode === "PRESENSI_HARIAN") ||
      templates[0];

    const finalTemplate = customMessage?.trim() || chosenTpl.isiTemplate;
    const resolvedName =
      recipientName ||
      targetStudent?.namaOrtu ||
      (targetStudent ? `Orang Tua ${targetStudent.namaLengkap}` : "Penerima Uji");

    const result = await sendManualOrBroadcastWhatsapp({
      recipients: [
        {
          studentId: targetStudent?.id || null,
          recipientName: resolvedName,
          recipientPhone: normalizedPhone,
          studentName: targetStudent?.namaLengkap || "Siswa Uji SIMESA",
          nis: targetStudent?.nis || "2024001",
          kelas: targetStudent?.kelas || "X-A",
        },
      ],
      pesanTemplate: finalTemplate,
      templateKode: chosenTpl?.kode || null,
      kategori: "Uji Kirim",
      triggerMode: "TEST",
      sentByUserId: authCtx.userId,
    });

    await logActivity({
      userId: authCtx.userId,
      userName: authCtx.session.user.name || "Administrator",
      userRole: authCtx.primaryRole.toLowerCase(),
      action: "CREATE",
      module: "WHATSAPP_BOT",
      targetId: targetStudent?.id || normalizedPhone,
      targetName: `${resolvedName} (${normalizedPhone})`,
      description: `Mengirim pesan uji WhatsApp ke ${resolvedName} (${normalizedPhone})`,
      ipAddress: getRequestIp(authCtx.reqHeaders),
    });

    return NextResponse.json({
      success: true,
      log: result.logs[0] || null,
      simulatedCount: result.simulatedCount,
      queuedCount: result.queuedCount,
    });
  } catch (error: unknown) {
    console.error("[POST /api/whatsapp/test] Error:", error);
    return NextResponse.json(
      { error: "Gagal mengirim pesan uji." },
      { status: 500 }
    );
  }
}
