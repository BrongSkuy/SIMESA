import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { curriculumTargets } from "@/db/schema";
import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { getRequestAuth } from "@/lib/rbac-server";
import { logActivity } from "@/lib/audit-server";
import {
  parseJsonBody,
  predicateThresholdsPutSchema,
} from "@/lib/api-validation";
import {
  DEFAULT_KKM_FALLBACK,
  DEFAULT_KKM_KEY,
  PREDICATE_CONFIG_KEY,
  parsePredicateThresholds,
  validatePredicateThresholds,
} from "@/lib/erapor-utils";

export const dynamic = "force-dynamic";

function extractIp(reqHeaders: Headers): string {
  return (
    reqHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    reqHeaders.get("x-real-ip") ||
    "127.0.0.1"
  );
}

// GET /api/academic/predikat — Ambil batas minimal predikat A, B, C, D sekolah
export async function GET() {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const list = await db.select().from(curriculumTargets).all();
    const defaultRow = list.find((item) => item.mapel === DEFAULT_KKM_KEY);
    const predRow = list.find((item) => item.mapel === PREDICATE_CONFIG_KEY);
    const defaultKkm = defaultRow ? defaultRow.kkm : DEFAULT_KKM_FALLBACK;
    const thresholds = parsePredicateThresholds(predRow?.capaianKompetensi);

    return NextResponse.json({
      thresholds,
      defaultKkm,
    });
  } catch (err: unknown) {
    const msg =
      err instanceof Error ? err.message : "Gagal memuat standar predikat";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

// PUT /api/academic/predikat — Simpan batas minimal predikat A, B, C, D (Khusus ADMIN & SUPERADMIN)
export async function PUT(request: NextRequest) {
  const reqHeaders = await headers();
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!authCtx.access.isAdmin) {
    return NextResponse.json(
      {
        error:
          "Akses ditolak. Hanya Administrator atau Superadmin yang berwenang mengubah batas nilai predikat.",
      },
      { status: 403 }
    );
  }

  try {
    const parsed = await parseJsonBody(request, predicateThresholdsPutSchema);
    if (!parsed.success) return parsed.response;

    const checked = validatePredicateThresholds(parsed.data);
    if (!checked.valid) {
      return NextResponse.json({ error: checked.error }, { status: 400 });
    }

    const nextThresholds = checked.data;
    const serialized = JSON.stringify(nextThresholds);
    const nowIso = new Date().toISOString();

    const existing = await db
      .select({ id: curriculumTargets.id })
      .from(curriculumTargets)
      .where(eq(curriculumTargets.mapel, PREDICATE_CONFIG_KEY))
      .all();

    if (existing.length > 0) {
      await db
        .update(curriculumTargets)
        .set({
          kkm: nextThresholds.minC,
          capaianKompetensi: serialized,
          updatedAt: nowIso,
        })
        .where(eq(curriculumTargets.mapel, PREDICATE_CONFIG_KEY));
    } else {
      await db.insert(curriculumTargets).values({
        mapel: PREDICATE_CONFIG_KEY,
        kkm: nextThresholds.minC,
        tingkat: "Semua",
        capaianKompetensi: serialized,
        updatedAt: nowIso,
      });
    }

    await logActivity({
      userId: authCtx.session.user.id,
      userName: authCtx.session.user.name || "Administrator",
      userRole: authCtx.primaryRole.toLowerCase(),
      action: "UPDATE",
      module: "AKADEMIK_NILAI",
      targetId: PREDICATE_CONFIG_KEY,
      targetName: "Standar Batas Nilai Predikat",
      description: `Memperbarui batas minimal predikat E-Rapor (A >= ${nextThresholds.minA}, B >= ${nextThresholds.minB}, C >= ${nextThresholds.minC}, D < ${nextThresholds.minC})`,
      details: nextThresholds as unknown as Record<string, unknown>,
      ipAddress: extractIp(reqHeaders),
    });

    return NextResponse.json({
      success: true,
      thresholds: nextThresholds,
      message: `Batas nilai predikat diperbarui (A minimal ${nextThresholds.minA}, B minimal ${nextThresholds.minB}, C minimal ${nextThresholds.minC})`,
    });
  } catch (err: unknown) {
    const msg =
      err instanceof Error ? err.message : "Gagal menyimpan batas predikat";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
