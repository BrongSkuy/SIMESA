import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { lmsMaterials } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getRequestAuth, getRequestIp } from "@/lib/rbac-server";
import {
  lmsMaterialUpdateSchema,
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
  parseYouTubeEmbedUrl,
  validateSafeExternalUrl,
  type LmsStorageProvider,
} from "@/lib/lms";

// GET /api/lms/materials/[id]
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
    const [material] = await db
      .select()
      .from(lmsMaterials)
      .where(eq(lmsMaterials.id, id))
      .limit(1);

    if (!material) {
      return NextResponse.json(
        { error: "Materi tidak ditemukan" },
        { status: 404 }
      );
    }

    if (authCtx.access.canSubmitLms) {
      const stu = await getStudentProfileForLms(authCtx.userId, false);
      if (
        !stu.ok ||
        !material.isPublished ||
        stu.student.kelas !== material.kelas
      ) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      return NextResponse.json(material);
    }

    const scopeCheck = await authorizeLmsSubjectScope(
      authCtx,
      material.kelas,
      material.mapel,
      "read"
    );
    if (!scopeCheck.ok) {
      return NextResponse.json(
        { error: scopeCheck.error },
        { status: scopeCheck.status }
      );
    }

    return NextResponse.json(material);
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Gagal memuat detail materi LMS";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

// PATCH /api/lms/materials/[id]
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
  const parsed = await parseJsonBody(request, lmsMaterialUpdateSchema);
  if (!parsed.success) return parsed.response;
  const body = parsed.data;

  try {
    await ensureLmsTables();
    const [existing] = await db
      .select()
      .from(lmsMaterials)
      .where(eq(lmsMaterials.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: "Materi tidak ditemukan" },
        { status: 404 }
      );
    }

    // Cek kewenangan pada cakupan lama & baru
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
    const newScope =
      nextKelas !== existing.kelas || nextMapel !== existing.mapel
        ? await authorizeLmsSubjectScope(authCtx, nextKelas, nextMapel, "write")
        : oldScope;
    if (!newScope.ok) {
      return NextResponse.json(
        { error: newScope.error },
        { status: newScope.status }
      );
    }

    const nextTipe = body.tipeMateri ?? existing.tipeMateri;
    let finalKontenTeks =
      body.kontenTeks !== undefined ? body.kontenTeks : existing.kontenTeks;
    let finalFileUrl =
      body.fileUrl !== undefined ? body.fileUrl : existing.fileUrl;
    let finalFileName =
      body.fileName !== undefined ? body.fileName : existing.fileName;
    let finalFileSize =
      body.fileSize !== undefined ? body.fileSize : existing.fileSize;
    let finalStorageProvider: LmsStorageProvider | null =
      body.storageProvider !== undefined
        ? body.storageProvider
        : (existing.storageProvider as LmsStorageProvider | null);
    let finalVideoUrl =
      body.videoUrl !== undefined ? body.videoUrl : existing.videoUrl;

    if (nextTipe === "Dokumen") {
      if (!finalFileUrl) {
        return NextResponse.json(
          { error: "Berkas dokumen materi wajib tersedia untuk tipe Dokumen." },
          { status: 400 }
        );
      }
      const ownerCheck = assertLmsFileOwnership({
        userId: authCtx.userId,
        fileUrl: finalFileUrl,
        existingAllowedUrl: existing.fileUrl,
        isAdmin: authCtx.access.isAdmin,
      });
      if (!ownerCheck.ok) {
        return NextResponse.json({ error: ownerCheck.error }, { status: 403 });
      }
      if (!ownerCheck.pathname) {
        const safeExt = validateSafeExternalUrl(finalFileUrl);
        if (!safeExt) {
          return NextResponse.json(
            { error: "Tautan berkas dokumen tidak valid." },
            { status: 400 }
          );
        }
        finalFileUrl = safeExt;
        finalStorageProvider = "EXTERNAL";
      } else {
        finalStorageProvider = resolvePrivateStorageProviderServer(
          finalFileUrl === existing.fileUrl
            ? (existing.storageProvider as LmsStorageProvider | null)
            : null
        );
      }
      finalKontenTeks = null;
      finalVideoUrl = null;
    } else if (nextTipe === "Video") {
      if (!finalVideoUrl) {
        return NextResponse.json(
          { error: "Tautan video YouTube wajib diisi untuk tipe Video." },
          { status: 400 }
        );
      }
      const yt = parseYouTubeEmbedUrl(finalVideoUrl);
      if (!yt) {
        return NextResponse.json(
          { error: "Tautan video harus berasal dari YouTube yang sah." },
          { status: 400 }
        );
      }
      finalVideoUrl = yt.watchUrl;
      finalStorageProvider = "EXTERNAL";
      finalFileUrl = null;
      finalFileName = null;
      finalFileSize = null;
      finalKontenTeks = null;
    } else if (nextTipe === "Tautan") {
      if (!finalVideoUrl) {
        return NextResponse.json(
          { error: "Tautan eksternal wajib diisi untuk tipe Tautan." },
          { status: 400 }
        );
      }
      const safeLink = validateSafeExternalUrl(finalVideoUrl);
      if (!safeLink) {
        return NextResponse.json(
          { error: "Tautan eksternal harus berupa URL http atau https yang sah." },
          { status: 400 }
        );
      }
      finalVideoUrl = safeLink;
      finalStorageProvider = "EXTERNAL";
      finalFileUrl = null;
      finalFileName = null;
      finalFileSize = null;
      finalKontenTeks = null;
    } else {
      if (!finalKontenTeks) {
        return NextResponse.json(
          { error: "Konten teks materi wajib diisi untuk tipe Teks." },
          { status: 400 }
        );
      }
      finalFileUrl = null;
      finalFileName = null;
      finalFileSize = null;
      finalStorageProvider = null;
      finalVideoUrl = null;
    }

    const oldFileUrl = existing.fileUrl;
    const oldStorageProvider =
      existing.storageProvider as LmsStorageProvider | null;

    const [updated] = await db
      .update(lmsMaterials)
      .set({
        judul: body.judul ?? existing.judul,
        deskripsi:
          body.deskripsi !== undefined ? body.deskripsi || null : existing.deskripsi,
        mapel: nextMapel,
        kelas: nextKelas,
        periode: resolveValidLmsPeriode(body.periode, existing.periode),
        teacherId:
          nextKelas !== existing.kelas || nextMapel !== existing.mapel
            ? newScope.teacherId
            : existing.teacherId,
        teacherName:
          nextKelas !== existing.kelas || nextMapel !== existing.mapel
            ? newScope.teacherName
            : existing.teacherName,
        tipeMateri: nextTipe,
        kontenTeks: finalKontenTeks,
        fileUrl: finalFileUrl,
        fileName: finalFileName,
        fileSize: finalFileSize,
        storageProvider: finalStorageProvider,
        videoUrl: finalVideoUrl,
        isPublished:
          body.isPublished !== undefined ? body.isPublished : existing.isPublished,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(lmsMaterials.id, id))
      .returning();

    // Bersihkan berkas lama bila diganti atau dihapus setelah commit DB sukses
    if (oldFileUrl && oldFileUrl !== updated.fileUrl) {
      await cleanupLmsFileIfUnreferenced(oldFileUrl, oldStorageProvider);
    }

    await logActivity({
      userId: authCtx.userId,
      userName: authCtx.session.user.name || "Pengguna",
      userRole: authCtx.primaryRole.toLowerCase(),
      action: "UPDATE",
      module: "LMS",
      targetId: updated.id,
      targetName: updated.judul,
      description: `Memperbarui materi LMS "${updated.judul}" pada kelas ${updated.kelas} mata pelajaran ${updated.mapel}`,
      details: {
        kelas: updated.kelas,
        mapel: updated.mapel,
        tipeMateri: updated.tipeMateri,
        isPublished: updated.isPublished,
      },
      ipAddress: getRequestIp(authCtx.reqHeaders),
    });

    return NextResponse.json(updated);
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Gagal memperbarui materi LMS";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

// DELETE /api/lms/materials/[id]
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
      .from(lmsMaterials)
      .where(eq(lmsMaterials.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: "Materi tidak ditemukan" },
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

    await db.delete(lmsMaterials).where(eq(lmsMaterials.id, id));

    if (existing.fileUrl) {
      await cleanupLmsFileIfUnreferenced(
        existing.fileUrl,
        existing.storageProvider as LmsStorageProvider | null
      );
    }

    await logActivity({
      userId: authCtx.userId,
      userName: authCtx.session.user.name || "Pengguna",
      userRole: authCtx.primaryRole.toLowerCase(),
      action: "DELETE",
      module: "LMS",
      targetId: existing.id,
      targetName: existing.judul,
      description: `Menghapus materi LMS "${existing.judul}" dari kelas ${existing.kelas} mata pelajaran ${existing.mapel}`,
      ipAddress: getRequestIp(authCtx.reqHeaders),
    });

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Gagal menghapus materi LMS";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
