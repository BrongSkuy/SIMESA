import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import {
  extracurriculars,
  extracurricularEnrollments,
} from "@/db/schema";
import { user } from "@/db/auth-schema";
import { count, eq } from "drizzle-orm";
import { getRequestAuth } from "@/lib/rbac-server";
import { ensureExtracurricularTables } from "@/lib/ekskul-db";
import { canUserManageExtracurricular } from "@/lib/extracurricular-server";
import {
  extracurricularPatchSchema,
  parseJsonBody,
} from "@/lib/api-validation";
import { logActivity } from "@/lib/audit-server";

export const dynamic = "force-dynamic";

interface Params {
  params: Promise<{ id: string }>;
}

// PATCH /api/extracurriculars/[id] — Edit detail ekstrakurikuler (Admin penuh; Pembina hanya jadwal/lokasi/deskripsi/buka-tutup)
export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const authCtx = await getRequestAuth();
    if (!authCtx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await ensureExtracurricularTables();
    const { id } = await params;

    const [existing] = await db
      .select()
      .from(extracurriculars)
      .where(eq(extracurriculars.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: "Data ekstrakurikuler tidak ditemukan" },
        { status: 404 }
      );
    }

    const canManage = await canUserManageExtracurricular(authCtx, existing);
    if (!canManage) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const parsed = await parseJsonBody(req, extracurricularPatchSchema);
    if (!parsed.success) return parsed.response;
    const data = parsed.data;

    const isMasterAdmin = authCtx.access.canManageExtracurricularMaster;
    const updatePayload: Partial<typeof extracurriculars.$inferInsert> = {
      updatedAt: Date.now(),
    };

    if (data.deskripsi !== undefined) updatePayload.deskripsi = data.deskripsi || null;
    if (data.jadwal !== undefined) updatePayload.jadwal = data.jadwal || null;
    if (data.lokasi !== undefined) updatePayload.lokasi = data.lokasi || null;
    if (data.isOpenRegistration !== undefined) {
      updatePayload.isOpenRegistration = data.isOpenRegistration;
    }

    if (isMasterAdmin) {
      if (data.nama !== undefined && data.nama.trim()) {
        const allOther = await db
          .select({ id: extracurriculars.id, nama: extracurriculars.nama })
          .from(extracurriculars)
          .all();
        const dup = allOther.find(
          (e) =>
            e.id !== id &&
            e.nama.trim().toLowerCase() === data.nama!.trim().toLowerCase()
        );
        if (dup) {
          return NextResponse.json(
            { error: `Nama ekstrakurikuler "${data.nama}" sudah digunakan.` },
            { status: 409 }
          );
        }
        updatePayload.nama = data.nama.trim();
      }
      if (data.kategori !== undefined && data.kategori.trim()) {
        updatePayload.kategori = data.kategori.trim();
      }
      if (data.kuota !== undefined) {
        if (data.kuota === null || data.kuota === "") {
          updatePayload.kuota = null;
        } else {
          const num = Number(data.kuota);
          if (!Number.isInteger(num) || num < 1 || num > 500) {
            return NextResponse.json(
              { error: "Kuota anggota harus bilangan bulat antara 1 sampai 500" },
              { status: 400 }
            );
          }
          updatePayload.kuota = num;
        }
      }
      if (data.pembinaUserId !== undefined) {
        if (!data.pembinaUserId) {
          updatePayload.pembinaUserId = null;
          updatePayload.pembinaNama = data.pembinaNama || null;
        } else {
          const [uRow] = await db
            .select({ id: user.id, name: user.name })
            .from(user)
            .where(eq(user.id, data.pembinaUserId))
            .limit(1);
          if (uRow) {
            updatePayload.pembinaUserId = uRow.id;
            updatePayload.pembinaNama = uRow.name;
          }
        }
      } else if (data.pembinaNama !== undefined) {
        updatePayload.pembinaNama = data.pembinaNama || null;
      }
      if (data.isActive !== undefined) {
        updatePayload.isActive = data.isActive;
      }
    }

    const [updated] = await db
      .update(extracurriculars)
      .set(updatePayload)
      .where(eq(extracurriculars.id, id))
      .returning();

    await logActivity({
      userId: authCtx.userId,
      userName: authCtx.session.user.name || "Pengelola Ekskul",
      userRole: authCtx.primaryRole.toLowerCase(),
      action: "UPDATE",
      module: "AKADEMIK_NILAI",
      targetId: updated.id,
      targetName: updated.nama,
      description: `Memperbarui data ekstrakurikuler ${updated.nama}`,
      details: {
        isOpenRegistration: updated.isOpenRegistration,
        pembinaNama: updated.pembinaNama,
        kuota: updated.kuota,
      },
    });

    return NextResponse.json({
      success: true,
      message: `Data ekstrakurikuler ${updated.nama} berhasil diperbarui`,
      extracurricular: updated,
    });
  } catch (err: unknown) {
    console.error("Error PATCH /api/extracurriculars/[id]:", err);
    return NextResponse.json(
      { error: "Gagal memperbarui ekstrakurikuler" },
      { status: 500 }
    );
  }
}

// DELETE /api/extracurriculars/[id] — Hapus atau arsipkan ekstrakurikuler (Khusus ADMIN & SUPERADMIN)
export async function DELETE(_req: NextRequest, { params }: Params) {
  try {
    const authCtx = await getRequestAuth();
    if (!authCtx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!authCtx.access.canManageExtracurricularMaster) {
      return NextResponse.json(
        {
          error:
            "Akses ditolak. Hanya Administrator atau Superadmin yang dapat menghapus ekstrakurikuler.",
        },
        { status: 403 }
      );
    }

    await ensureExtracurricularTables();
    const { id } = await params;

    const [existing] = await db
      .select()
      .from(extracurriculars)
      .where(eq(extracurriculars.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: "Data ekstrakurikuler tidak ditemukan" },
        { status: 404 }
      );
    }

    const [usage] = await db
      .select({ total: count() })
      .from(extracurricularEnrollments)
      .where(eq(extracurricularEnrollments.extracurricularId, id));

    const usedCount = Number(usage?.total ?? 0);

    if (usedCount > 0) {
      await db
        .update(extracurriculars)
        .set({
          isActive: false,
          isOpenRegistration: false,
          updatedAt: Date.now(),
        })
        .where(eq(extracurriculars.id, id));
    } else {
      await db.delete(extracurriculars).where(eq(extracurriculars.id, id));
    }

    await logActivity({
      userId: authCtx.userId,
      userName: authCtx.session.user.name || "Administrator",
      userRole: authCtx.primaryRole.toLowerCase(),
      action: "DELETE",
      module: "AKADEMIK_NILAI",
      targetId: existing.id,
      targetName: existing.nama,
      description:
        usedCount > 0
          ? `Mengarsipkan ekstrakurikuler ${existing.nama} karena memiliki ${usedCount} riwayat keanggotaan siswa`
          : `Menghapus ekstrakurikuler ${existing.nama}`,
      details: { archived: usedCount > 0, historyCount: usedCount },
    });

    return NextResponse.json({
      success: true,
      archived: usedCount > 0,
      message:
        usedCount > 0
          ? `Ekstrakurikuler ${existing.nama} dinonaktifkan (diarsipkan) agar riwayat nilai E-Rapor tetap terjaga.`
          : `Ekstrakurikuler ${existing.nama} berhasil dihapus.`,
    });
  } catch (err: unknown) {
    console.error("Error DELETE /api/extracurriculars/[id]:", err);
    return NextResponse.json(
      { error: "Gagal menghapus ekstrakurikuler" },
      { status: 500 }
    );
  }
}
