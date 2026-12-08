import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { whatsappTemplates } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getRequestAuth, getRequestIp } from "@/lib/rbac-server";
import {
  parseJsonBody,
  whatsappTemplateUpsertSchema,
} from "@/lib/api-validation";
import { logActivity } from "@/lib/audit-server";
import { getOrInitWhatsappTemplates } from "@/lib/whatsapp-server";

// GET /api/whatsapp/templates — daftar template teks pesan
export async function GET() {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canViewWhatsapp) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const rows = await getOrInitWhatsappTemplates();
    return NextResponse.json(rows);
  } catch (error: unknown) {
    console.error("[GET /api/whatsapp/templates] Error:", error);
    return NextResponse.json(
      { error: "Gagal mengambil daftar template pesan." },
      { status: 500 }
    );
  }
}

async function handleUpsert(request: NextRequest) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canManageWhatsapp) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const parsed = await parseJsonBody(request, whatsappTemplateUpsertSchema);
  if (!parsed.success) return parsed.response;
  const { id, kode, nama, kategori, isiTemplate, isActive } = parsed.data;
  const cleanKode = kode.toUpperCase().replace(/[^A-Z0-9_]/g, "_");
  const nowIso = new Date().toISOString();

  try {
    const existing = id
      ? await db
          .select()
          .from(whatsappTemplates)
          .where(eq(whatsappTemplates.id, id))
          .limit(1)
      : await db
          .select()
          .from(whatsappTemplates)
          .where(eq(whatsappTemplates.kode, cleanKode))
          .limit(1);

    let saved;
    if (existing.length > 0) {
      if (id && existing[0].kode !== cleanKode) {
        const [dupKode] = await db
          .select({ id: whatsappTemplates.id })
          .from(whatsappTemplates)
          .where(eq(whatsappTemplates.kode, cleanKode))
          .limit(1);
        if (dupKode && dupKode.id !== existing[0].id) {
          return NextResponse.json(
            { error: "Kode template sudah digunakan." },
            { status: 409 }
          );
        }
      }
      const [updated] = await db
        .update(whatsappTemplates)
        .set({
          kode: cleanKode,
          nama,
          kategori,
          isiTemplate,
          ...(isActive !== undefined ? { isActive } : {}),
          updatedAt: nowIso,
        })
        .where(eq(whatsappTemplates.id, existing[0].id))
        .returning();
      saved = updated;
    } else {
      const [inserted] = await db
        .insert(whatsappTemplates)
        .values({
          kode: cleanKode,
          nama,
          kategori,
          isiTemplate,
          isActive: isActive ?? true,
          updatedAt: nowIso,
        })
        .returning();
      saved = inserted;
    }

    await logActivity({
      userId: authCtx.userId,
      userName: authCtx.session.user.name || "Administrator",
      userRole: authCtx.primaryRole.toLowerCase(),
      action: existing.length > 0 ? "UPDATE" : "CREATE",
      module: "WHATSAPP_BOT",
      targetId: saved.id,
      targetName: saved.nama,
      description: `Menyimpan template pesan WhatsApp ${saved.nama} (${saved.kode})`,
      ipAddress: getRequestIp(authCtx.reqHeaders),
    });

    return NextResponse.json({ success: true, template: saved });
  } catch (error: unknown) {
    console.error("[UPSERT /api/whatsapp/templates] Error:", error);
    const errMsg = error instanceof Error ? error.message : "";
    if (errMsg.toLowerCase().includes("unique")) {
      return NextResponse.json(
        { error: "Kode template sudah digunakan." },
        { status: 409 }
      );
    }
    return NextResponse.json(
      { error: "Gagal menyimpan template pesan." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  return handleUpsert(request);
}

export async function PUT(request: NextRequest) {
  return handleUpsert(request);
}
