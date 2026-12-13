import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { lmsMaterials } from "@/db/schema";
import { and, desc, eq, or } from "drizzle-orm";
import { getRequestAuth, getRequestIp } from "@/lib/rbac-server";
import {
  lmsMaterialCreateSchema,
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
  parseYouTubeEmbedUrl,
  validateSafeExternalUrl,
  type LmsStorageProvider,
} from "@/lib/lms";

// GET /api/lms/materials?periode=...&kelas=...&mapel=...&tipe=...&search=...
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
    const tipeParam = sp.get("tipe")?.trim();
    const searchParam = sp.get("search")?.trim().toLowerCase() || "";

    const conditions = [];
    if (periodeParam && periodeParam !== "all") {
      conditions.push(eq(lmsMaterials.periode, periodeParam));
    }
    if (tipeParam && tipeParam !== "all") {
      conditions.push(
        eq(
          lmsMaterials.tipeMateri,
          tipeParam as "Dokumen" | "Video" | "Tautan" | "Teks"
        )
      );
    }

    if (authCtx.access.canSubmitLms) {
      const stu = await getStudentProfileForLms(authCtx.userId, false);
      if (!stu.ok) {
        return NextResponse.json({ error: stu.error }, { status: stu.status });
      }
      conditions.push(eq(lmsMaterials.kelas, stu.student.kelas));
      conditions.push(eq(lmsMaterials.isPublished, true));
      if (mapelParam && mapelParam !== "all") {
        conditions.push(eq(lmsMaterials.mapel, mapelParam));
      }
    } else if (!authCtx.access.isAdmin && !authCtx.access.isExecutiveReadOnly) {
      // Guru: ketat hanya pasangan (kelas, mapel) yang diampu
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
        and(eq(lmsMaterials.kelas, s.kelas), eq(lmsMaterials.mapel, s.mapel))
      );
      conditions.push(or(...scopeConds));
    } else {
      if (kelasParam && kelasParam !== "all") {
        conditions.push(eq(lmsMaterials.kelas, kelasParam));
      }
      if (mapelParam && mapelParam !== "all") {
        conditions.push(eq(lmsMaterials.mapel, mapelParam));
      }
    }

    const rows =
      conditions.length > 0
        ? await db
            .select()
            .from(lmsMaterials)
            .where(and(...conditions))
            .orderBy(desc(lmsMaterials.createdAt))
            .all()
        : await db
            .select()
            .from(lmsMaterials)
            .orderBy(desc(lmsMaterials.createdAt))
            .all();

    const filtered = searchParam
      ? rows.filter(
          (r) =>
            r.judul.toLowerCase().includes(searchParam) ||
            (r.deskripsi || "").toLowerCase().includes(searchParam) ||
            r.mapel.toLowerCase().includes(searchParam) ||
            r.teacherName.toLowerCase().includes(searchParam)
        )
      : rows;

    return NextResponse.json(filtered);
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Gagal mengambil daftar materi LMS";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

// POST /api/lms/materials — buat materi pembelajaran baru
export async function POST(request: NextRequest) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canManageLms) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const parsed = await parseJsonBody(request, lmsMaterialCreateSchema);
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

    const { activePeriode } = await getActivePeriodeServer();
    const resolvedPeriode = resolveValidLmsPeriode(body.periode, activePeriode);

    // Validasi spesifik sesuai tipeMateri & bersihkan kolom tidak relevan
    let finalKontenTeks: string | null = null;
    let finalFileUrl: string | null = null;
    let finalFileName: string | null = null;
    let finalFileSize: number | null = null;
    let finalStorageProvider: LmsStorageProvider | null = null;
    let finalVideoUrl: string | null = null;

    if (body.tipeMateri === "Dokumen") {
      if (!body.fileUrl) {
        return NextResponse.json(
          { error: "Berkas dokumen materi wajib diunggah terlebih dahulu." },
          { status: 400 }
        );
      }
      const ownerCheck = assertLmsFileOwnership({
        userId: authCtx.userId,
        fileUrl: body.fileUrl,
        isAdmin: authCtx.access.isAdmin,
      });
      if (!ownerCheck.ok) {
        return NextResponse.json({ error: ownerCheck.error }, { status: 403 });
      }
      if (!ownerCheck.pathname) {
        const safeExt = validateSafeExternalUrl(body.fileUrl);
        if (!safeExt) {
          return NextResponse.json(
            { error: "Tautan berkas dokumen tidak valid." },
            { status: 400 }
          );
        }
        finalFileUrl = safeExt;
        finalStorageProvider = "EXTERNAL";
      } else {
        finalFileUrl = body.fileUrl;
        finalStorageProvider = resolvePrivateStorageProviderServer();
      }
      finalFileName = body.fileName || "dokumen-materi";
      finalFileSize = body.fileSize ?? null;
    } else if (body.tipeMateri === "Video") {
      if (!body.videoUrl) {
        return NextResponse.json(
          { error: "Tautan video YouTube wajib diisi untuk tipe materi Video." },
          { status: 400 }
        );
      }
      const yt = parseYouTubeEmbedUrl(body.videoUrl);
      if (!yt) {
        return NextResponse.json(
          {
            error:
              "Tautan video harus berasal dari YouTube yang sah (contoh: https://www.youtube.com/watch?v=...).",
          },
          { status: 400 }
        );
      }
      finalVideoUrl = yt.watchUrl;
      finalStorageProvider = "EXTERNAL";
    } else if (body.tipeMateri === "Tautan") {
      if (!body.videoUrl) {
        return NextResponse.json(
          { error: "Tautan referensi eksternal wajib diisi untuk tipe materi Tautan." },
          { status: 400 }
        );
      }
      const safeLink = validateSafeExternalUrl(body.videoUrl);
      if (!safeLink) {
        return NextResponse.json(
          { error: "Tautan eksternal harus diawali dengan https:// atau http:// yang sah." },
          { status: 400 }
        );
      }
      finalVideoUrl = safeLink;
      finalStorageProvider = "EXTERNAL";
    } else {
      // Tipe "Teks"
      if (!body.kontenTeks) {
        return NextResponse.json(
          { error: "Isi materi bacaan wajib diisi untuk tipe materi Teks." },
          { status: 400 }
        );
      }
      finalKontenTeks = body.kontenTeks;
    }

    const nowIso = new Date().toISOString();
    const [created] = await db
      .insert(lmsMaterials)
      .values({
        judul: body.judul,
        deskripsi: body.deskripsi || null,
        mapel: body.mapel,
        kelas: body.kelas,
        periode: resolvedPeriode,
        teacherId: scopeCheck.teacherId,
        teacherName: scopeCheck.teacherName,
        createdByUserId: authCtx.userId,
        tipeMateri: body.tipeMateri,
        kontenTeks: finalKontenTeks,
        fileUrl: finalFileUrl,
        fileName: finalFileName,
        fileSize: finalFileSize,
        storageProvider: finalStorageProvider,
        videoUrl: finalVideoUrl,
        isPublished: body.isPublished ?? true,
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
      description: `Menambahkan materi LMS "${created.judul}" (${created.tipeMateri}) untuk kelas ${created.kelas} mata pelajaran ${created.mapel}`,
      details: {
        kelas: created.kelas,
        mapel: created.mapel,
        periode: created.periode,
        tipeMateri: created.tipeMateri,
        isPublished: created.isPublished,
      },
      ipAddress: getRequestIp(authCtx.reqHeaders),
    });

    return NextResponse.json(created, { status: 201 });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Gagal menyimpan materi LMS";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
