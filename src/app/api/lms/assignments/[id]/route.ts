import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { lmsAssignments, lmsSubmissions } from "@/db/schema";
import { and, eq, sql } from "drizzle-orm";
import { getRequestAuth, getRequestIp } from "@/lib/rbac-server";
import {
  lmsAssignmentUpdateSchema,
  parseJsonBody,
} from "@/lib/api-validation";
import { logActivity } from "@/lib/audit-server";
import { ensureLmsTables } from "@/lib/lms-db";
import {
  assertLmsFileOwnership,
  authorizeLmsSubjectScope,
  cleanupLmsFileIfUnreferenced,
  getStudentProfileForLms,
  resolvePrivateStorageProviderServer,
  resolveValidLmsPeriode,
} from "@/lib/lms-server";
import {
  normalizeWibDeadline,
  validateSafeExternalUrl,
  type LmsStorageProvider,
} from "@/lib/lms";

// GET /api/lms/assignments/[id]
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canViewLms) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;

  try {
    await ensureLmsTables();
    const [assignment] = await db
      .select()
      .from(lmsAssignments)
      .where(eq(lmsAssignments.id, id))
      .limit(1);

    if (!assignment) {
      return NextResponse.json(
        { error: "Tugas tidak ditemukan" },
        { status: 404 }
      );
    }

    if (authCtx.access.canSubmitLms) {
      const stu = await getStudentProfileForLms(authCtx.userId, false);
      if (!stu.ok || assignment.status === "Draf") {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      const [mySub] = await db
        .select()
        .from(lmsSubmissions)
        .where(
          and(
            eq(lmsSubmissions.assignmentId, id),
            eq(lmsSubmissions.studentId, stu.student.id)
          )
        )
        .limit(1);

      if (stu.student.kelas !== assignment.kelas && !mySub) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }

      return NextResponse.json({
        ...assignment,
        mySubmission: mySub || null,
      });
    }

    const scopeCheck = await authorizeLmsSubjectScope(
      authCtx,
      assignment.kelas,
      assignment.mapel,
      "read"
    );
    if (!scopeCheck.ok) {
      return NextResponse.json(
        { error: scopeCheck.error },
        { status: scopeCheck.status }
      );
    }

    return NextResponse.json(assignment);
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Gagal memuat detail tugas LMS";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

// PATCH /api/lms/assignments/[id]
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canManageLms) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;
  const parsed = await parseJsonBody(request, lmsAssignmentUpdateSchema);
  if (!parsed.success) return parsed.response;
  const body = parsed.data;

  try {
    await ensureLmsTables();
    const [existing] = await db
      .select()
      .from(lmsAssignments)
      .where(eq(lmsAssignments.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: "Tugas tidak ditemukan" },
        { status: 404 }
      );
    }

    const oldScope = await authorizeLmsSubjectScope(
      authCtx,
      existing.kelas,
      existing.mapel,
      "write"
    );
    if (!oldScope.ok) {
      return NextResponse.json(
        { error: oldScope.error },
        { status: oldScope.status }
      );
    }

    const nextKelas = body.kelas ?? existing.kelas;
    const nextMapel = body.mapel ?? existing.mapel;
    const isScopeChanging =
      nextKelas !== existing.kelas || nextMapel !== existing.mapel;

    const [subStats] = await db
      .select({
        count: sql<number>`count(*)`,
        maxScore: sql<number | null>`max(${lmsSubmissions.nilai})`,
      })
      .from(lmsSubmissions)
      .where(eq(lmsSubmissions.assignmentId, id));

    const existingSubCount = Number(subStats?.count || 0);
    const highestRecordedScore =
      subStats?.maxScore !== null && subStats?.maxScore !== undefined
        ? Number(subStats.maxScore)
        : null;

    // Audit Rule 6: Tolak 409 jika kelas/mapel diubah saat sudah ada pengumpulan siswa
    if (isScopeChanging && existingSubCount > 0) {
      return NextResponse.json(
        {
          error:
            "Kelas atau mata pelajaran tugas tidak dapat diubah karena sudah terdapat pengumpulan jawaban siswa.",
        },
        { status: 409 }
      );
    }

    const nextSkorMaksimal = body.skorMaksimal ?? existing.skorMaksimal;
    // Audit Rule 6: Tolak 409 jika skorMaksimal diturunkan di bawah nilai tertinggi yang tercatat
    if (
      highestRecordedScore !== null &&
      nextSkorMaksimal < highestRecordedScore
    ) {
      return NextResponse.json(
        {
          error: `Skor maksimal tidak dapat diturunkan di bawah nilai tertinggi siswa yang sudah tercatat (${highestRecordedScore}).`,
        },
        { status: 409 }
      );
    }

    const newScope = isScopeChanging
      ? await authorizeLmsSubjectScope(authCtx, nextKelas, nextMapel, "write")
      : oldScope;
    if (!newScope.ok) {
      return NextResponse.json(
        { error: newScope.error },
        { status: newScope.status }
      );
    }

    let nextDeadline = existing.batasWaktu;
    if (body.batasWaktu !== undefined) {
      const normalized = normalizeWibDeadline(body.batasWaktu);
      if (!normalized) {
        return NextResponse.json(
          { error: "Format batas waktu pengumpulan WIB tidak valid." },
          { status: 400 }
        );
      }
      nextDeadline = normalized;
    }

    let finalLampiranUrl =
      body.lampiranUrl !== undefined ? body.lampiranUrl : existing.lampiranUrl;
    let finalLampiranNama =
      body.lampiranNama !== undefined
        ? body.lampiranNama
        : existing.lampiranNama;
    let finalLampiranSize =
      body.lampiranSize !== undefined
        ? body.lampiranSize
        : existing.lampiranSize;
    let finalLampiranProvider: LmsStorageProvider | null =
      body.lampiranStorageProvider !== undefined
        ? body.lampiranStorageProvider
        : (existing.lampiranStorageProvider as LmsStorageProvider | null);

    if (finalLampiranUrl) {
      const ownerCheck = assertLmsFileOwnership({
        userId: authCtx.userId,
        fileUrl: finalLampiranUrl,
        existingAllowedUrl: existing.lampiranUrl,
        isAdmin: authCtx.access.isAdmin,
      });
      if (!ownerCheck.ok) {
        return NextResponse.json({ error: ownerCheck.error }, { status: 403 });
      }
      if (!ownerCheck.pathname) {
        const safeExt = validateSafeExternalUrl(finalLampiranUrl);
        if (!safeExt) {
          return NextResponse.json(
            { error: "Tautan lampiran tugas tidak valid." },
            { status: 400 }
          );
        }
        finalLampiranUrl = safeExt;
        finalLampiranProvider = "EXTERNAL";
      } else {
        finalLampiranProvider = resolvePrivateStorageProviderServer(
          finalLampiranUrl === existing.lampiranUrl
            ? (existing.lampiranStorageProvider as LmsStorageProvider | null)
            : null
        );
      }
    } else {
      finalLampiranNama = null;
      finalLampiranSize = null;
      finalLampiranProvider = null;
    }

    const oldLampiranUrl = existing.lampiranUrl;
    const oldLampiranProvider =
      existing.lampiranStorageProvider as LmsStorageProvider | null;

    const [updated] = await db
      .update(lmsAssignments)
      .set({
        judul: body.judul ?? existing.judul,
        instruksi: body.instruksi ?? existing.instruksi,
        mapel: nextMapel,
        kelas: nextKelas,
        periode: resolveValidLmsPeriode(body.periode, existing.periode),
        teacherId: isScopeChanging ? newScope.teacherId : existing.teacherId,
        teacherName: isScopeChanging
          ? newScope.teacherName
          : existing.teacherName,
        batasWaktu: nextDeadline,
        izinkanTerlambat:
          body.izinkanTerlambat !== undefined
            ? body.izinkanTerlambat
            : existing.izinkanTerlambat,
        skorMaksimal: nextSkorMaksimal,
        lampiranUrl: finalLampiranUrl,
        lampiranNama: finalLampiranNama,
        lampiranSize: finalLampiranSize,
        lampiranStorageProvider: finalLampiranProvider,
        status: body.status ?? existing.status,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(lmsAssignments.id, id))
      .returning();

    if (oldLampiranUrl && oldLampiranUrl !== updated.lampiranUrl) {
      await cleanupLmsFileIfUnreferenced(oldLampiranUrl, oldLampiranProvider);
    }

    await logActivity({
      userId: authCtx.userId,
      userName: authCtx.session.user.name || "Pengguna",
      userRole: authCtx.primaryRole.toLowerCase(),
      action: "UPDATE",
      module: "LMS",
      targetId: updated.id,
      targetName: updated.judul,
      description: `Memperbarui tugas LMS "${updated.judul}" pada kelas ${updated.kelas} mata pelajaran ${updated.mapel}`,
      details: {
        status: updated.status,
        batasWaktu: updated.batasWaktu,
        skorMaksimal: updated.skorMaksimal,
      },
      ipAddress: getRequestIp(authCtx.reqHeaders),
    });

    return NextResponse.json(updated);
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Gagal memperbarui tugas LMS";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

// DELETE /api/lms/assignments/[id]
export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canManageLms) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;

  try {
    await ensureLmsTables();
    const [existing] = await db
      .select()
      .from(lmsAssignments)
      .where(eq(lmsAssignments.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: "Tugas tidak ditemukan" },
        { status: 404 }
      );
    }

    const scopeCheck = await authorizeLmsSubjectScope(
      authCtx,
      existing.kelas,
      existing.mapel,
      "write"
    );
    if (!scopeCheck.ok) {
      return NextResponse.json(
        { error: scopeCheck.error },
        { status: scopeCheck.status }
      );
    }

    const relatedSubmissions = await db
      .select({
        fileUrl: lmsSubmissions.fileUrl,
        storageProvider: lmsSubmissions.storageProvider,
      })
      .from(lmsSubmissions)
      .where(eq(lmsSubmissions.assignmentId, id))
      .all();

    await db.transaction(async (tx) => {
      await tx.delete(lmsSubmissions).where(eq(lmsSubmissions.assignmentId, id));
      await tx.delete(lmsAssignments).where(eq(lmsAssignments.id, id));
    });

    // Bersihkan seluruh file privat (lampiran tugas + jawaban siswa) pasca-commit
    const filesToCleanup: Array<{
      url: string | null;
      provider: LmsStorageProvider | null;
    }> = [
      {
        url: existing.lampiranUrl,
        provider: existing.lampiranStorageProvider as LmsStorageProvider | null,
      },
      ...relatedSubmissions.map((s) => ({
        url: s.fileUrl,
        provider: s.storageProvider as LmsStorageProvider | null,
      })),
    ];

    await Promise.all(
      filesToCleanup
        .filter((f) => Boolean(f.url))
        .map((f) => cleanupLmsFileIfUnreferenced(f.url, f.provider))
    );

    await logActivity({
      userId: authCtx.userId,
      userName: authCtx.session.user.name || "Pengguna",
      userRole: authCtx.primaryRole.toLowerCase(),
      action: "DELETE",
      module: "LMS",
      targetId: existing.id,
      targetName: existing.judul,
      description: `Menghapus tugas LMS "${existing.judul}" beserta ${relatedSubmissions.length} catatan pengumpulan siswa`,
      ipAddress: getRequestIp(authCtx.reqHeaders),
    });

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Gagal menghapus tugas LMS";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
