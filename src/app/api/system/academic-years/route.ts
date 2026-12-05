import { NextRequest, NextResponse } from "next/server";
import {
  parseJsonBody,
  academicYearCreateSchema,
  academicYearUpdateSchema,
} from "@/lib/api-validation";
import { db } from "@/db";
import { academicYears } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { getRequestAuth } from "@/lib/rbac-server";
import { logActivity } from "@/lib/audit-server";

function validateTahunAjaranFormat(tahunAjaran: string): string | null {
  const match = /^(\d{4})\/(\d{4})$/.exec(tahunAjaran.trim());
  if (!match) {
    return "Format Tahun Ajaran harus YYYY/YYYY (contoh: 2025/2026)";
  }
  const startYear = Number(match[1]);
  const endYear = Number(match[2]);
  if (endYear !== startYear + 1) {
    return `Tahun ajaran harus berurutan 1 tahun (contoh: ${startYear}/${startYear + 1})`;
  }
  return null;
}

// GET /api/system/academic-years — Get all academic years (readable by any authenticated role)
export async function GET() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const list = await db.select().from(academicYears).all();
    // Sort logically by tahunAjaran descending, then semester descending (Genap before Ganjil if same year)
    const sortedList = list.sort((a, b) => {
      if (a.tahunAjaran !== b.tahunAjaran) {
        return b.tahunAjaran.localeCompare(a.tahunAjaran);
      }
      return b.semester.localeCompare(a.semester);
    });
    return NextResponse.json(sortedList);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Gagal mengambil data tahun ajaran";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

// POST /api/system/academic-years — Create new academic year
export async function POST(request: NextRequest) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canAccessDataManagement) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const parsed = await parseJsonBody(request, academicYearCreateSchema);
    if (!parsed.success) return parsed.response;
    const { tahunAjaran, semester, isActive } = parsed.data;

    const formatErr = validateTahunAjaranFormat(String(tahunAjaran));
    if (formatErr) {
      return NextResponse.json({ error: formatErr }, { status: 400 });
    }

    // Check if duplicate exists
    const existing = await db
      .select()
      .from(academicYears)
      .where(
        and(
          eq(academicYears.tahunAjaran, tahunAjaran.trim()),
          eq(academicYears.semester, semester)
        )
      )
      .all();

    if (existing.length > 0) {
      return NextResponse.json(
        { error: "Periode tahun ajaran dan semester tersebut sudah terdaftar" },
        { status: 400 }
      );
    }

    const allYears = await db.select().from(academicYears).all();
    const hasAnyActive = allYears.some((y) => y.isActive);
    const shouldBeActive = Boolean(isActive) || !hasAnyActive;

    const inserted = await db.transaction(async (tx) => {
      if (shouldBeActive) {
        await tx.update(academicYears).set({ isActive: false }).run();
      }

      const [row] = await tx
        .insert(academicYears)
        .values({
          tahunAjaran: tahunAjaran.trim(),
          semester,
          isActive: shouldBeActive,
        })
        .returning();
      return row;
    });

    return NextResponse.json(inserted);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Gagal menyimpan tahun ajaran";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

// PUT /api/system/academic-years — Update/Toggle active academic year or update fields
export async function PUT(request: NextRequest) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canAccessDataManagement) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const { session, primaryRole } = authCtx;

  try {
    const parsed = await parseJsonBody(request, academicYearUpdateSchema);
    if (!parsed.success) return parsed.response;
    const { id, tahunAjaran, semester, isActive } = parsed.data;

    const allYears = await db.select().from(academicYears).all();
    const current = allYears.find((y) => y.id === id);
    if (!current) {
      return NextResponse.json({ error: "Tahun ajaran tidak ditemukan" }, { status: 404 });
    }

    const nextTahunAjaran =
      tahunAjaran !== undefined ? String(tahunAjaran).trim() : current.tahunAjaran;
    const nextSemester = semester !== undefined ? semester : current.semester;

    const formatErr = validateTahunAjaranFormat(nextTahunAjaran);
    if (formatErr) {
      return NextResponse.json({ error: formatErr }, { status: 400 });
    }

    // Check duplicate against other rows
    const duplicate = allYears.find(
      (y) =>
        y.id !== id &&
        y.tahunAjaran === nextTahunAjaran &&
        y.semester === nextSemester
    );
    if (duplicate) {
      return NextResponse.json(
        { error: "Periode tahun ajaran dan semester tersebut sudah terdaftar" },
        { status: 400 }
      );
    }

    // Prevent deactivating the sole active period
    if (isActive === false && current.isActive) {
      const otherActive = allYears.some((y) => y.id !== id && y.isActive);
      if (!otherActive) {
        return NextResponse.json(
          {
            error:
              "Tidak dapat menonaktifkan satu-satunya periode yang sedang aktif. Aktifkan periode lain terlebih dahulu.",
          },
          { status: 400 }
        );
      }
    }

    const oldPeriode = `${current.tahunAjaran}-${current.semester}`;
    const nextPeriode = `${nextTahunAjaran}-${nextSemester}`;

    const updatePayload: Record<string, unknown> = {};
    if (tahunAjaran !== undefined) updatePayload.tahunAjaran = nextTahunAjaran;
    if (semester !== undefined) updatePayload.semester = nextSemester;
    if (isActive !== undefined) updatePayload.isActive = Boolean(isActive);

    const updated = await db.transaction(async (tx) => {
      if (isActive) {
        await tx.update(academicYears).set({ isActive: false }).run();
      }

      const [row] = await tx
        .update(academicYears)
        .set(updatePayload)
        .where(eq(academicYears.id, id))
        .returning();

      // Cascade perubahan tag periode ke seluruh tabel operasional bila tahunAjaran/semester berubah
      if (oldPeriode !== nextPeriode) {
        const {
          attendance,
          spkScores,
          spkGradingCategories,
          spkResults,
          spkPublishStatus,
          leaderboardArchives,
          studentViolations,
          studentReportNotes,
        } = await import("@/db/schema");

        await tx
          .update(attendance)
          .set({ periode: nextPeriode })
          .where(eq(attendance.periode, oldPeriode))
          .run();
        await tx
          .update(spkScores)
          .set({ periode: nextPeriode })
          .where(eq(spkScores.periode, oldPeriode))
          .run();
        await tx
          .update(spkGradingCategories)
          .set({ periode: nextPeriode })
          .where(eq(spkGradingCategories.periode, oldPeriode))
          .run();
        await tx
          .update(spkResults)
          .set({ periode: nextPeriode })
          .where(eq(spkResults.periode, oldPeriode))
          .run();
        await tx
          .update(spkPublishStatus)
          .set({ periode: nextPeriode })
          .where(eq(spkPublishStatus.periode, oldPeriode))
          .run();
        await tx
          .update(leaderboardArchives)
          .set({ periode: nextPeriode })
          .where(eq(leaderboardArchives.periode, oldPeriode))
          .run();
        await tx
          .update(studentViolations)
          .set({ periode: nextPeriode })
          .where(eq(studentViolations.periode, oldPeriode))
          .run();
        await tx
          .update(studentReportNotes)
          .set({ periode: nextPeriode })
          .where(eq(studentReportNotes.periode, oldPeriode))
          .run();
      }

      return row;
    });

    // Catat ke riwayat aktivitas (audit trail)
    if (updated) {
      const reqHeaders = await headers();
      const ipAddress =
        reqHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() ||
        reqHeaders.get("x-real-ip") ||
        "127.0.0.1";

      const safePeriode = `${updated.tahunAjaran} Semester ${updated.semester}`.replace(/\//g, "-");
      await logActivity({
        userId: session.user.id,
        userName: session.user.name || "Administrator",
        userRole: primaryRole.toLowerCase(),
        action: "UPDATE",
        module: "SISTEM",
        targetId: updated.id,
        targetName: `Tahun Ajaran ${safePeriode}`,
        description: isActive
          ? `Mengaktifkan tahun ajaran resmi ${safePeriode} untuk seluruh sistem SIMESA`
          : `Memperbarui konfigurasi tahun ajaran ${safePeriode}`,
        details: updatePayload,
        ipAddress,
      });
    }

    return NextResponse.json(updated);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Gagal mengupdate tahun ajaran";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

// DELETE /api/system/academic-years — Delete an academic year
export async function DELETE(request: NextRequest) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canAccessDataManagement) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json({ error: "ID wajib diisi" }, { status: 400 });
    }

    // Check if the one to delete is active
    const [target] = await db.select().from(academicYears).where(eq(academicYears.id, id)).all();
    if (!target) {
      return NextResponse.json({ error: "Tahun ajaran tidak ditemukan" }, { status: 404 });
    }

    if (target.isActive) {
      return NextResponse.json(
        { error: "Tahun ajaran yang sedang aktif tidak dapat dihapus" },
        { status: 400 }
      );
    }

    const [deleted] = await db
      .delete(academicYears)
      .where(eq(academicYears.id, id))
      .returning();

    return NextResponse.json({ success: true, deleted });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Gagal menghapus tahun ajaran";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
