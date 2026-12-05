import { NextRequest, NextResponse } from "next/server";
import { parseJsonBody, spkPublishPostSchema } from "@/lib/api-validation";
import { db } from "@/db";
import {
  spkCriteria,
  spkPublishStatus,
  spkResults,
  academicYears,
} from "@/db/schema";
import { eq } from "drizzle-orm";
import { calculateSPK, validateSPKCriteriaFilled } from "@/lib/spk";
import { DEFAULT_PERIODE } from "@/lib/utils";
import { getRequestAuth, getRequestIp } from "@/lib/rbac-server";
import { logActivity } from "@/lib/audit-server";

export async function GET() {
  const authCtx = await getRequestAuth();
  if (!authCtx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const [activeYear] = await db.select().from(academicYears).where(eq(academicYears.isActive, true));
    const activePeriode = activeYear ? `${activeYear.tahunAjaran}-${activeYear.semester}` : DEFAULT_PERIODE;

    const [status] = await db.select().from(spkPublishStatus).where(eq(spkPublishStatus.periode, activePeriode));
    const canSeePublisher = authCtx.access.isAdmin || authCtx.access.isExecutiveReadOnly;
    return NextResponse.json({
      periode: activePeriode,
      isPublished: status?.isPublished ?? false,
      publishedAt: status?.publishedAt ?? null,
      publishedBy: canSeePublisher ? (status?.publishedBy ?? null) : null,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Gagal mengambil status publikasi";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const authCtx = await getRequestAuth();
  if (!authCtx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (!authCtx.access.canPublishSpk) {
    return NextResponse.json(
      { error: "Forbidden: Hanya admin yang dapat mempublikasikan leaderboard" },
      { status: 403 }
    );
  }
  const { session } = authCtx;

  const parsed = await parseJsonBody(request, spkPublishPostSchema);
  if (!parsed.success) return parsed.response;
  const { periode, bypassValidation } = parsed.data;

  try {
    // 0. Pastikan periode cocok dengan periode aktif & total bobot kriteria = 100%
    const [activeYear] = await db
      .select()
      .from(academicYears)
      .where(eq(academicYears.isActive, true));
    const activePeriode = activeYear
      ? `${activeYear.tahunAjaran}-${activeYear.semester}`
      : DEFAULT_PERIODE;

    if (periode !== activePeriode) {
      return NextResponse.json(
        {
          error: `Publikasi hanya diperbolehkan untuk periode aktif (${activePeriode}).`,
        },
        { status: 400 }
      );
    }

    const criteriaList = await db.select().from(spkCriteria).all();
    const totalWeight = criteriaList.reduce((acc, c) => acc + c.bobot, 0);
    if (totalWeight !== 100) {
      return NextResponse.json(
        {
          error: `Total bobot kriteria SPK saat ini ${totalWeight}%. Sesuaikan menjadi tepat 100% sebelum mempublikasikan leaderboard.`,
        },
        { status: 400 }
      );
    }

    // 1. Strict Validation - check if all criteria are filled for all students
    if (!bypassValidation) {
      const validation = await validateSPKCriteriaFilled("umum", periode);
      if (!validation.isValid) {
        return NextResponse.json({
          error: "Validasi Gagal: Ada kriteria penilaian yang belum diisi untuk beberapa siswa.",
          isValid: false,
          missing: validation.missing,
        }, { status: 400 });
      }
    }

    // Check if already published
    const existingStatus = await db.select().from(spkPublishStatus).where(eq(spkPublishStatus.periode, periode));
    if (existingStatus.length > 0 && existingStatus[0].isPublished) {
       return NextResponse.json({ error: "Leaderboard untuk semester ini sudah dipublish" }, { status: 400 });
    }

    // Run the calculation for "umum"
    const resultsUmum = await calculateSPK("umum", periode);
    if (!resultsUmum || resultsUmum.length === 0) {
       return NextResponse.json({ error: "Tidak ada data siswa untuk dihitung" }, { status: 400 });
    }

    interface SpkCalculatedItem {
      studentId: string;
      kelas: string;
      rank: number;
      rawScore: number;
      persentase: number;
      detailRaw: Record<string, number>;
    }

    const rowsToInsert = (resultsUmum as unknown as SpkCalculatedItem[]).map((r) => ({
       studentId: r.studentId,
       periode: periode,
       kelas: r.kelas,
       rank: r.rank,
       rawScore: r.rawScore,
       persentase: r.persentase,
       details: JSON.stringify(r.detailRaw),
    }));

    const nowIso = new Date().toISOString();
    await db.transaction(async (tx) => {
      await tx.delete(spkResults).where(eq(spkResults.periode, periode));
      await tx.insert(spkResults).values(rowsToInsert);

      if (existingStatus.length > 0) {
        await tx
          .update(spkPublishStatus)
          .set({ isPublished: true, publishedAt: nowIso, publishedBy: session.user.id })
          .where(eq(spkPublishStatus.periode, periode));
      } else {
        await tx.insert(spkPublishStatus).values({
          periode,
          isPublished: true,
          publishedAt: nowIso,
          publishedBy: session.user.id,
        });
      }
    });

    await logActivity({
      userId: session.user.id,
      userName: session.user.name || "Administrator",
      userRole: authCtx.primaryRole.toLowerCase(),
      action: "APPROVE",
      module: "SISTEM",
      targetId: periode,
      targetName: `Leaderboard SPK ${periode}`,
      description: `Mempublikasikan leaderboard SPK SAW periode ${periode} (${rowsToInsert.length} siswa)`,
      details: { periode, totalStudents: rowsToInsert.length, bypassValidation: Boolean(bypassValidation) },
      ipAddress: getRequestIp(authCtx.reqHeaders),
    });

    return NextResponse.json({ success: true, message: "Leaderboard berhasil dipublish!" });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Gagal mempublish SPK";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const authCtx = await getRequestAuth();
  if (!authCtx) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  if (!authCtx.access.canPublishSpk) {
    return NextResponse.json(
      { error: "Forbidden: Hanya admin yang dapat membatalkan publikasi leaderboard" },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(request.url);
  const periode = searchParams.get("periode");
  if (!periode) return NextResponse.json({ error: "Parameter periode wajib" }, { status: 400 });

  try {
     // Check if published
     const existingStatus = await db.select().from(spkPublishStatus).where(eq(spkPublishStatus.periode, periode));
     if (existingStatus.length === 0 || !existingStatus[0].isPublished) {
        return NextResponse.json({ error: "Leaderboard untuk semester ini memang belum dipublish" }, { status: 400 });
     }

     await db.transaction(async (tx) => {
       await tx
         .update(spkPublishStatus)
         .set({ isPublished: false, publishedAt: null, publishedBy: null })
         .where(eq(spkPublishStatus.periode, periode));

       await tx.delete(spkResults).where(eq(spkResults.periode, periode));
     });

     await logActivity({
       userId: authCtx.session.user.id,
       userName: authCtx.session.user.name || "Administrator",
       userRole: authCtx.primaryRole.toLowerCase(),
       action: "UPDATE",
       module: "SISTEM",
       targetId: periode,
       targetName: `Leaderboard SPK ${periode}`,
       description: `Membatalkan publikasi leaderboard SPK SAW periode ${periode}`,
       details: { periode },
       ipAddress: getRequestIp(authCtx.reqHeaders),
     });

     return NextResponse.json({ success: true, message: "Publikasi leaderboard berhasil dibatalkan!" });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Gagal membatalkan publikasi";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
