import { NextRequest, NextResponse } from "next/server";
import { parseJsonBody, spkCriteriaPutSchema } from "@/lib/api-validation";
import { db } from "@/db";
import { spkCriteria } from "@/db/schema";
import { eq } from "drizzle-orm";
import { syncPublishedSpkSnapshotIfActive } from "@/lib/spk";
import { ensureSpkDisciplineSchema } from "@/lib/spk-discipline-db";
import { getRequestAuth, getRequestIp } from "@/lib/rbac-server";
import { logActivity } from "@/lib/audit-server";

// GET /api/spk-criteria — list all criteria
export async function GET() {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (
    !authCtx.access.canViewSpkConfig &&
    !authCtx.access.canViewGrades &&
    !authCtx.access.canViewLeaderboard
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  await ensureSpkDisciplineSchema();
  const result = await db.select().from(spkCriteria).all();
  return NextResponse.json(result);
}

// PUT /api/spk-criteria — batch update bobot & auto-sync published leaderboard cache
export async function PUT(request: NextRequest) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canEditSpkConfig) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const parsed = await parseJsonBody(request, spkCriteriaPutSchema);
    if (!parsed.success) return parsed.response;
    const body = parsed.data;

    await ensureSpkDisciplineSchema();
    const existingCriteria = await db.select().from(spkCriteria).all();
    const existingIds = new Set(existingCriteria.map((c) => c.id));
    const seenPayloadIds = new Set<string>();

    for (const item of body) {
      if (!existingIds.has(item.id)) {
        return NextResponse.json(
          { error: `Kriteria dengan ID ${item.id} tidak ditemukan.` },
          { status: 400 }
        );
      }
      if (seenPayloadIds.has(item.id)) {
        return NextResponse.json(
          { error: "Terdapat duplikasi ID kriteria pada permintaan pembaruan bobot." },
          { status: 400 }
        );
      }
      seenPayloadIds.add(item.id);
    }

    if (seenPayloadIds.size !== existingIds.size) {
      return NextResponse.json(
        {
          error: `Seluruh ${existingIds.size} kriteria SPK wajib dikirim sekaligus agar total bobot tervalidasi akurat.`,
        },
        { status: 400 }
      );
    }

    // Validate total = 100
    const total = body.reduce((sum, c) => sum + c.bobot, 0);
    if (total !== 100) {
      return NextResponse.json(
        { error: `Total bobot harus 100%. Saat ini: ${total}%` },
        { status: 400 }
      );
    }

    // Update atomically inside a transaction
    await db.transaction(async (tx) => {
      for (const item of body) {
        await tx
          .update(spkCriteria)
          .set({ bobot: item.bobot })
          .where(eq(spkCriteria.id, item.id));
      }
    });

    // Auto-sync cached spkResults if active period leaderboard is already published
    const synced = await syncPublishedSpkSnapshotIfActive();

    const updated = await db.select().from(spkCriteria).all();

    await logActivity({
      userId: authCtx.session.user.id,
      userName: authCtx.session.user.name || "Administrator",
      userRole: authCtx.primaryRole.toLowerCase(),
      action: "UPDATE",
      module: "SISTEM",
      targetId: "spk_criteria",
      targetName: "Bobot Kriteria SPK SAW",
      description: `Memperbarui konfigurasi bobot kriteria SPK SAW (${updated.map((c) => `${c.namaKriteria}: ${c.bobot}%`).join(", ")})`,
      details: {
        weights: updated.map((c) => ({
          id: c.id,
          namaKriteria: c.namaKriteria,
          bobot: c.bobot,
        })),
        snapshotResynced: synced,
      },
      ipAddress: getRequestIp(authCtx.reqHeaders),
    });

    return NextResponse.json(updated);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Gagal menyimpan bobot";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
