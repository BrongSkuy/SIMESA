import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { lmsAssignments, lmsSubmissions, students } from "@/db/schema";
import { and, desc, eq, inArray, or } from "drizzle-orm";
import { getRequestAuth, getRequestIp } from "@/lib/rbac-server";
import {
  lmsAssignmentCreateSchema,
  parseJsonBody,
} from "@/lib/api-validation";
import { logActivity } from "@/lib/audit-server";
import { ensureLmsTables } from "@/lib/lms-db";
import {
  assertLmsFileOwnership,
  authorizeLmsSubjectScope,
  getActivePeriodeServer,
  getStudentProfileForLms,
  getTeacherLmsScope,
  resolvePrivateStorageProviderServer,
  resolveValidLmsPeriode,
} from "@/lib/lms-server";
import {
  normalizeWibDeadline,
  validateSafeExternalUrl,
  type LmsAssignmentDto,
  type LmsStorageProvider,
} from "@/lib/lms";

// GET /api/lms/assignments?periode=...&kelas=...&mapel=...&status=...&search=...
export async function GET(request: NextRequest) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canViewLms) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    await ensureLmsTables();
    const sp = request.nextUrl.searchParams;
    const periodeParam = sp.get("periode")?.trim();
    const kelasParam = sp.get("kelas")?.trim();
    const mapelParam = sp.get("mapel")?.trim();
    const statusParam = sp.get("status")?.trim();
    const searchParam = sp.get("search")?.trim().toLowerCase() || "";

    const conditions = [];
    if (periodeParam && periodeParam !== "all") {
      conditions.push(eq(lmsAssignments.periode, periodeParam));
    }

    if (authCtx.access.canSubmitLms) {
      const stu = await getStudentProfileForLms(authCtx.userId, false);
      if (!stu.ok) {
        return NextResponse.json({ error: stu.error }, { status: stu.status });
      }
      const studentFilterConds = [...conditions];
      studentFilterConds.push(inArray(lmsAssignments.status, ["Aktif", "Ditutup"]));
      if (mapelParam && mapelParam !== "all") {
        studentFilterConds.push(eq(lmsAssignments.mapel, mapelParam));
      }
      if (statusParam && (statusParam === "Aktif" || statusParam === "Ditutup")) {
        studentFilterConds.push(eq(lmsAssignments.status, statusParam));
      }

      const [classRows, allMySubs] = await Promise.all([
        db
          .select()
          .from(lmsAssignments)
          .where(
            and(
              eq(lmsAssignments.kelas, stu.student.kelas),
              ...studentFilterConds
            )
          )
          .orderBy(desc(lmsAssignments.batasWaktu))
          .all(),
        db
          .select()
          .from(lmsSubmissions)
          .where(eq(lmsSubmissions.studentId, stu.student.id))
          .all(),
      ]);

      // Sertakan tugas dari kelas lama yang sudah memiliki riwayat pengumpulan siswa ini
      const classRowIdSet = new Set(classRows.map((r) => r.id));
      const extraSubmittedAsgIds = allMySubs
        .map((s) => s.assignmentId)
        .filter((aid) => !classRowIdSet.has(aid));
      const extraRows =
        extraSubmittedAsgIds.length > 0
          ? await db
              .select()
              .from(lmsAssignments)
              .where(
                and(
                  inArray(lmsAssignments.id, extraSubmittedAsgIds),
                  ...studentFilterConds
                )
              )
              .all()
          : [];

      const rows = [...classRows, ...extraRows].sort((a, b) =>
        b.batasWaktu.localeCompare(a.batasWaktu)
      );
      const subMap = new Map(allMySubs.map((s) => [s.assignmentId, s]));

      const result: LmsAssignmentDto[] = rows
        .filter((r) =>
          searchParam
            ? r.judul.toLowerCase().includes(searchParam) ||
              r.instruksi.toLowerCase().includes(searchParam) ||
              r.mapel.toLowerCase().includes(searchParam)
            : true
        )
        .map((r) => ({
          ...r,
          lampiranStorageProvider:
            (r.lampiranStorageProvider as LmsStorageProvider | null) ?? null,
          mySubmission: subMap.get(r.id)
            ? {
                ...subMap.get(r.id)!,
                storageProvider:
                  (subMap.get(r.id)!.storageProvider as LmsStorageProvider | null) ??
                  null,
              }
            : null,
        }));

      return NextResponse.json(result);
    }

    // Admin, Executive, atau Guru
    if (
      statusParam &&
      (statusParam === "Aktif" ||
        statusParam === "Ditutup" ||
        statusParam === "Draf")
    ) {
      conditions.push(eq(lmsAssignments.status, statusParam));
    }

    if (!authCtx.access.isAdmin && !authCtx.access.isExecutiveReadOnly) {
      const { scope } = await getTeacherLmsScope(authCtx.userId);
      if (scope.length === 0) {
        return NextResponse.json([]);
      }
      const filteredScope = scope.filter(
        (s) =>
          (!kelasParam || kelasParam === "all" || s.kelas === kelasParam) &&
          (!mapelParam || mapelParam === "all" || s.mapel === mapelParam)
      );
      if (filteredScope.length === 0) {
        return NextResponse.json([]);
      }
      const scopeConds = filteredScope.map((s) =>
        and(eq(lmsAssignments.kelas, s.kelas), eq(lmsAssignments.mapel, s.mapel))
      );
      conditions.push(or(...scopeConds));
    } else {
      if (kelasParam && kelasParam !== "all") {
        conditions.push(eq(lmsAssignments.kelas, kelasParam));
      }
      if (mapelParam && mapelParam !== "all") {
        conditions.push(eq(lmsAssignments.mapel, mapelParam));
      }
    }

    const rows =
      conditions.length > 0
        ? await db
            .select()
            .from(lmsAssignments)
            .where(and(...conditions))
            .orderBy(desc(lmsAssignments.createdAt))
            .all()
        : await db
            .select()
            .from(lmsAssignments)
            .orderBy(desc(lmsAssignments.createdAt))
            .all();

    const filteredRows = searchParam
      ? rows.filter(
          (r) =>
            r.judul.toLowerCase().includes(searchParam) ||
            r.instruksi.toLowerCase().includes(searchParam) ||
            r.mapel.toLowerCase().includes(searchParam) ||
            r.teacherName.toLowerCase().includes(searchParam)
        )
      : rows;

    const asgIds = filteredRows.map((r) => r.id);
    const distinctClasses = Array.from(
      new Set(filteredRows.map((r) => r.kelas))
    );

    const [subs, activeClassStudents] = await Promise.all([
      asgIds.length > 0
        ? db
            .select({
              assignmentId: lmsSubmissions.assignmentId,
              studentId: lmsSubmissions.studentId,
              status: lmsSubmissions.status,
              isLate: lmsSubmissions.isLate,
            })
            .from(lmsSubmissions)
            .where(inArray(lmsSubmissions.assignmentId, asgIds))
            .all()
        : Promise.resolve([]),
      distinctClasses.length > 0
        ? db
            .select({ id: students.id, kelas: students.kelas })
            .from(students)
            .where(
              and(
                eq(students.status, "aktif"),
                inArray(students.kelas, distinctClasses)
              )
            )
            .all()
        : Promise.resolve([]),
    ]);

    const activeStudentIdsByClass = new Map<string, Set<string>>();
    for (const st of activeClassStudents) {
      const set = activeStudentIdsByClass.get(st.kelas) ?? new Set<string>();
      set.add(st.id);
      activeStudentIdsByClass.set(st.kelas, set);
    }

    const statsByAsg = new Map<
      string,
      { submitted: number; graded: number; late: number; submittedStudentIds: Set<string> }
    >();
    for (const sub of subs) {
      const curr = statsByAsg.get(sub.assignmentId) || {
        submitted: 0,
        graded: 0,
        late: 0,
        submittedStudentIds: new Set<string>(),
      };
      curr.submitted += 1;
      curr.submittedStudentIds.add(sub.studentId);
      if (sub.status === "Dinilai") curr.graded += 1;
      if (sub.isLate) curr.late += 1;
      statsByAsg.set(sub.assignmentId, curr);
    }

    const enriched: LmsAssignmentDto[] = filteredRows.map((r) => {
      const agg = statsByAsg.get(r.id) || {
        submitted: 0,
        graded: 0,
        late: 0,
        submittedStudentIds: new Set<string>(),
      };
      const activeIds = activeStudentIdsByClass.get(r.kelas) ?? new Set<string>();
      let extraSubmittedCount = 0;
      for (const sid of agg.submittedStudentIds) {
        if (!activeIds.has(sid)) extraSubmittedCount += 1;
      }
      return {
        ...r,
        lampiranStorageProvider:
          (r.lampiranStorageProvider as LmsStorageProvider | null) ?? null,
        totalSiswaKelas: activeIds.size + extraSubmittedCount,
        submittedCount: agg.submitted,
        gradedCount: agg.graded,
        lateCount: agg.late,
      };
    });

    return NextResponse.json(enriched);
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Gagal mengambil daftar tugas LMS";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

// POST /api/lms/assignments — buat tugas baru
export async function POST(request: NextRequest) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canManageLms) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const parsed = await parseJsonBody(request, lmsAssignmentCreateSchema);
  if (!parsed.success) return parsed.response;
  const body = parsed.data;

  try {
    await ensureLmsTables();

    const scopeCheck = await authorizeLmsSubjectScope(
      authCtx,
      body.kelas,
      body.mapel,
      "write"
    );
    if (!scopeCheck.ok) {
      return NextResponse.json(
        { error: scopeCheck.error },
        { status: scopeCheck.status }
      );
    }

    const normalizedDeadline = normalizeWibDeadline(body.batasWaktu);
    if (!normalizedDeadline) {
      return NextResponse.json(
        { error: "Format batas waktu pengumpulan WIB tidak valid." },
        { status: 400 }
      );
    }

    let finalLampiranUrl: string | null = null;
    let finalLampiranNama: string | null = null;
    let finalLampiranSize: number | null = null;
    let finalLampiranProvider: LmsStorageProvider | null = null;

    if (body.lampiranUrl) {
      const ownerCheck = assertLmsFileOwnership({
        userId: authCtx.userId,
        fileUrl: body.lampiranUrl,
        isAdmin: authCtx.access.isAdmin,
      });
      if (!ownerCheck.ok) {
        return NextResponse.json({ error: ownerCheck.error }, { status: 403 });
      }
      if (!ownerCheck.pathname) {
        const safeExt = validateSafeExternalUrl(body.lampiranUrl);
        if (!safeExt) {
          return NextResponse.json(
            { error: "Tautan lampiran tugas tidak valid." },
            { status: 400 }
          );
        }
        finalLampiranUrl = safeExt;
        finalLampiranProvider = "EXTERNAL";
      } else {
        finalLampiranUrl = body.lampiranUrl;
        finalLampiranProvider = resolvePrivateStorageProviderServer();
      }
      finalLampiranNama = body.lampiranNama || "lampiran-tugas";
      finalLampiranSize = body.lampiranSize ?? null;
    }

    const { activePeriode } = await getActivePeriodeServer();
    const resolvedPeriode = resolveValidLmsPeriode(body.periode, activePeriode);
    const nowIso = new Date().toISOString();

    const [created] = await db
      .insert(lmsAssignments)
      .values({
        judul: body.judul,
        instruksi: body.instruksi,
        mapel: body.mapel,
        kelas: body.kelas,
        periode: resolvedPeriode,
        teacherId: scopeCheck.teacherId,
        teacherName: scopeCheck.teacherName,
        createdByUserId: authCtx.userId,
        batasWaktu: normalizedDeadline,
        izinkanTerlambat: body.izinkanTerlambat ?? false,
        skorMaksimal: body.skorMaksimal ?? 100,
        lampiranUrl: finalLampiranUrl,
        lampiranNama: finalLampiranNama,
        lampiranSize: finalLampiranSize,
        lampiranStorageProvider: finalLampiranProvider,
        status: body.status ?? "Aktif",
        createdAt: nowIso,
        updatedAt: nowIso,
      })
      .returning();

    await logActivity({
      userId: authCtx.userId,
      userName: authCtx.session.user.name || scopeCheck.teacherName,
      userRole: authCtx.primaryRole.toLowerCase(),
      action: "CREATE",
      module: "LMS",
      targetId: created.id,
      targetName: created.judul,
      description: `Membuat tugas LMS "${created.judul}" untuk kelas ${created.kelas} mata pelajaran ${created.mapel}`,
      details: {
        kelas: created.kelas,
        mapel: created.mapel,
        periode: created.periode,
        batasWaktu: created.batasWaktu,
        status: created.status,
      },
      ipAddress: getRequestIp(authCtx.reqHeaders),
    });

    return NextResponse.json(created, { status: 201 });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Gagal membuat tugas LMS";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
