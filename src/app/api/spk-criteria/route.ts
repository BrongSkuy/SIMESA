import { NextRequest, NextResponse } from "next/server";
import { parseJsonBody, spkCriteriaPutSchema } from "@/lib/api-validation";
import { db } from "@/db";
import { academicYears, spkCriteria, spkPublishStatus, spkResults } from "@/db/schema";
import { eq } from "drizzle-orm";
import { calculateSPK } from "@/lib/spk";
import { ensureSpkDisciplineSchema } from "@/lib/spk-discipline-db";
import { DEFAULT_PERIODE } from "@/lib/utils";
import { getRequestAuth } from "@/lib/rbac-server";

// GET /api/spk-criteria — list all criteria
export async function GET() {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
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

    // Validate total = 100
    const total = body.reduce((sum, c) => sum + c.bobot, 0);
    if (total !== 100) {
      return NextResponse.json(
        { error: `Total bobot harus 100%. Saat ini: ${total}%` },
        { status: 400 }
      );
    }

    // Update each criteria
    for (const item of body) {
      await db
        .update(spkCriteria)
        .set({ bobot: item.bobot })
        .where(eq(spkCriteria.id, item.id));
    }

    // Auto-sync cached spkResults if active period leaderboard is already published
    const [activeYear] = await db
      .select()
      .from(academicYears)
      .where(eq(academicYears.isActive, true));
    const activePeriode = activeYear
      ? `${activeYear.tahunAjaran}-${activeYear.semester}`
      : DEFAULT_PERIODE;

    const [pubStatus] = await db
      .select()
      .from(spkPublishStatus)
      .where(eq(spkPublishStatus.periode, activePeriode));

    if (pubStatus?.isPublished) {
      const recalculated = await calculateSPK("umum", activePeriode);
      await db.transaction(async (tx) => {
        await tx
          .delete(spkResults)
          .where(eq(spkResults.periode, activePeriode));
        if (recalculated.length > 0) {
          await tx.insert(spkResults).values(
            recalculated.map((r) => ({
              studentId: r.studentId,
              periode: activePeriode,
              kelas: r.kelas,
              rank: r.rank,
              rawScore: r.rawScore,
              persentase: r.persentase,
              details: JSON.stringify(r.detailRaw || {}),
            }))
          );
        }
      });
    }

    const updated = await db.select().from(spkCriteria).all();
    return NextResponse.json(updated);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Gagal menyimpan bobot";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
