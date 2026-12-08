import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { students } from "@/db/schema";
import { and, asc, eq, like, or } from "drizzle-orm";
import { getRequestAuth, getRequestIp } from "@/lib/rbac-server";
import {
  parseJsonBody,
  whatsappRecipientPatchSchema,
} from "@/lib/api-validation";
import { logActivity } from "@/lib/audit-server";
import { normalizeIndonesiaPhone } from "@/lib/whatsapp";

// GET /api/whatsapp/recipients — daftar siswa dan kontak WhatsApp orang tua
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
    const search = searchParams.get("search")?.trim() || "";
    const kelas = searchParams.get("kelas")?.trim() || "all";
    const phoneFilter = searchParams.get("phoneFilter")?.trim() || "all";

    const conditions = [eq(students.status, "aktif")];
    if (kelas && kelas !== "all") {
      conditions.push(eq(students.kelas, kelas));
    }
    if (search) {
      const term = `%${search}%`;
      conditions.push(
        or(
          like(students.namaLengkap, term),
          like(students.nis, term),
          like(students.namaOrtu, term),
          like(students.noWaOrtu, term)
        )!
      );
    }

    const rows = await db
      .select({
        id: students.id,
        nis: students.nis,
        namaLengkap: students.namaLengkap,
        kelas: students.kelas,
        namaOrtu: students.namaOrtu,
        noWaOrtu: students.noWaOrtu,
        waOptIn: students.waOptIn,
      })
      .from(students)
      .where(and(...conditions))
      .orderBy(asc(students.kelas), asc(students.namaLengkap))
      .all();

    const filtered = rows.filter((r) => {
      const hasValidPhone = Boolean(normalizeIndonesiaPhone(r.noWaOrtu));
      if (phoneFilter === "has_phone") return hasValidPhone;
      if (phoneFilter === "missing_phone") return !hasValidPhone;
      return true;
    });

    return NextResponse.json(filtered);
  } catch (error: unknown) {
    console.error("[GET /api/whatsapp/recipients] Error:", error);
    return NextResponse.json(
      { error: "Gagal mengambil daftar nomor penerima." },
      { status: 500 }
    );
  }
}

// PATCH /api/whatsapp/recipients — edit cepat nama orang tua, nomor WA penerima & opt-in
export async function PATCH(request: NextRequest) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canManageWhatsapp) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const parsed = await parseJsonBody(request, whatsappRecipientPatchSchema);
  if (!parsed.success) return parsed.response;
  const { studentId, namaOrtu, noWaOrtu, waOptIn } = parsed.data;

  if (
    namaOrtu === undefined &&
    noWaOrtu === undefined &&
    waOptIn === undefined
  ) {
    return NextResponse.json(
      { error: "Tidak ada data kontak yang diperbarui." },
      { status: 400 }
    );
  }

  let normalizedPhone: string | null = null;
  if (noWaOrtu !== undefined && noWaOrtu !== null && noWaOrtu.trim() !== "") {
    normalizedPhone = normalizeIndonesiaPhone(noWaOrtu);
    if (!normalizedPhone) {
      return NextResponse.json(
        {
          error:
            "Format nomor WhatsApp penerima tidak valid. Gunakan format seperti +62 881-5372-813 atau 08123456789.",
        },
        { status: 400 }
      );
    }
  }

  try {
    const [existing] = await db
      .select()
      .from(students)
      .where(eq(students.id, studentId))
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: "Data siswa tidak ditemukan" },
        { status: 404 }
      );
    }

    const updateFields: Record<string, unknown> = {};
    if (namaOrtu !== undefined) {
      updateFields.namaOrtu = namaOrtu?.trim() || null;
    }
    if (noWaOrtu !== undefined) {
      updateFields.noWaOrtu = normalizedPhone;
    }
    if (waOptIn !== undefined) {
      updateFields.waOptIn = waOptIn;
    }

    const [updated] = await db
      .update(students)
      .set(updateFields)
      .where(eq(students.id, studentId))
      .returning();

    await logActivity({
      userId: authCtx.userId,
      userName: authCtx.session.user.name || "Administrator",
      userRole: authCtx.primaryRole.toLowerCase(),
      action: "UPDATE",
      module: "WHATSAPP_BOT",
      targetId: updated.id,
      targetName: updated.namaLengkap,
      description: `Memperbarui kontak WhatsApp orang tua untuk siswa ${updated.namaLengkap} (${updated.kelas})`,
      details: {
        namaOrtu: updated.namaOrtu,
        noWaOrtu: updated.noWaOrtu,
        waOptIn: updated.waOptIn,
      },
      ipAddress: getRequestIp(authCtx.reqHeaders),
    });

    return NextResponse.json({
      success: true,
      recipient: {
        id: updated.id,
        nis: updated.nis,
        namaLengkap: updated.namaLengkap,
        kelas: updated.kelas,
        namaOrtu: updated.namaOrtu,
        noWaOrtu: updated.noWaOrtu,
        waOptIn: updated.waOptIn,
      },
    });
  } catch (error: unknown) {
    console.error("[PATCH /api/whatsapp/recipients] Error:", error);
    return NextResponse.json(
      { error: "Gagal memperbarui kontak penerima." },
      { status: 500 }
    );
  }
}
