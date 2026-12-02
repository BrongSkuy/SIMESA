import { NextRequest, NextResponse } from "next/server";
import { headers } from "next/headers";
import { db } from "@/db";
import { violationTypes, studentViolations } from "@/db/schema";
import { auth } from "@/lib/auth";
import { eq, asc, count } from "drizzle-orm";
import { THRESHOLDS_CONFIG_CODE } from "@/lib/violations";
import { getPortalForRole } from "@/lib/rbac";
import { logActivity } from "@/lib/audit-server";
import { parseJsonBody, violationTypePostSchema } from "@/lib/api-validation";

// GET /api/violations/types — Ambil katalog jenis pelanggaran
export async function GET() {
  try {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const types = await db
      .select()
      .from(violationTypes)
      .where(eq(violationTypes.isActive, true))
      .orderBy(asc(violationTypes.kategori), asc(violationTypes.kode));

    return NextResponse.json({ types });
  } catch (error) {
    console.error("Error fetching violation types:", error);
    return NextResponse.json(
      { error: "Gagal mengambil katalog jenis pelanggaran" },
      { status: 500 }
    );
  }
}

// POST /api/violations/types — Tambah atau perbarui jenis pelanggaran (konfigurasi master)
export async function POST(req: NextRequest) {
  try {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const appRole = (session.user as Record<string, unknown>)?.appRole as string | undefined;
    const portal = getPortalForRole(appRole || "");
    if (portal !== "/admin" && portal !== "/guru") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const parsed = await parseJsonBody(req, violationTypePostSchema);
    if (!parsed.success) return parsed.response;
    const { id, kode, namaPelanggaran, kategori, poinDefault, deskripsiSanksi } =
      parsed.data;

    const normalizedKode = kode;
    const parsedPoin = poinDefault;

    if (normalizedKode === THRESHOLDS_CONFIG_CODE) {
      return NextResponse.json(
        { error: "Kode aturan ini dicadangkan oleh sistem" },
        { status: 400 }
      );
    }

    if (id) {
      const [existingRule] = await db
        .select({ id: violationTypes.id, kode: violationTypes.kode })
        .from(violationTypes)
        .where(eq(violationTypes.id, id))
        .limit(1);

      if (!existingRule || existingRule.kode === THRESHOLDS_CONFIG_CODE) {
        return NextResponse.json(
          { error: "Aturan pelanggaran tidak ditemukan" },
          { status: 404 }
        );
      }

      // Cek bentrok kode dengan aturan lain
      const [duplicate] = await db
        .select({ id: violationTypes.id })
        .from(violationTypes)
        .where(eq(violationTypes.kode, normalizedKode))
        .limit(1);

      if (duplicate && duplicate.id !== id) {
        return NextResponse.json(
          { error: `Kode aturan ${normalizedKode} sudah digunakan` },
          { status: 409 }
        );
      }

      // Update existing
      const [updated] = await db
        .update(violationTypes)
        .set({
          kode: normalizedKode,
          namaPelanggaran,
          kategori,
          poinDefault: parsedPoin,
          deskripsiSanksi: deskripsiSanksi || "",
        })
        .where(eq(violationTypes.id, id))
        .returning();

      await logActivity({
        userId: session.user.id,
        userName: session.user.name || "Pengelola Kesiswaan",
        userRole: appRole || "admin",
        action: "UPDATE",
        module: "BUKU_POIN",
        targetId: updated.id,
        targetName: `${updated.kode} - ${updated.namaPelanggaran}`,
        description: `Memperbarui aturan pelanggaran ${updated.kode} (${updated.namaPelanggaran}, +${updated.poinDefault} Poin)`,
        details: {
          kode: updated.kode,
          kategori: updated.kategori,
          poinDefault: updated.poinDefault,
        },
      });

      return NextResponse.json({
        success: true,
        message: "Jenis pelanggaran berhasil diperbarui",
        type: updated,
      });
    }

    // Cek kode unik sebelum insert baru
    const [existingByKode] = await db
      .select({ id: violationTypes.id, isActive: violationTypes.isActive })
      .from(violationTypes)
      .where(eq(violationTypes.kode, normalizedKode))
      .limit(1);

    if (existingByKode) {
      return NextResponse.json(
        {
          error: existingByKode.isActive
            ? `Kode aturan ${normalizedKode} sudah terdaftar`
            : `Kode aturan ${normalizedKode} pernah digunakan pada riwayat lama, gunakan kode lain`,
        },
        { status: 409 }
      );
    }

    // Insert new
    const [inserted] = await db
      .insert(violationTypes)
      .values({
        kode: normalizedKode,
        namaPelanggaran,
        kategori,
        poinDefault: parsedPoin,
        deskripsiSanksi: deskripsiSanksi || "",
        isActive: true,
      })
      .returning();

    await logActivity({
      userId: session.user.id,
      userName: session.user.name || "Pengelola Kesiswaan",
      userRole: appRole || "admin",
      action: "CREATE",
      module: "BUKU_POIN",
      targetId: inserted.id,
      targetName: `${inserted.kode} - ${inserted.namaPelanggaran}`,
      description: `Menambahkan aturan pelanggaran baru ${inserted.kode} (${inserted.namaPelanggaran}, +${inserted.poinDefault} Poin)`,
      details: {
        kode: inserted.kode,
        kategori: inserted.kategori,
        poinDefault: inserted.poinDefault,
      },
    });

    return NextResponse.json({
      success: true,
      message: "Jenis pelanggaran berhasil ditambahkan",
      type: inserted,
    });
  } catch (error) {
    console.error("Error saving violation type:", error);
    return NextResponse.json(
      { error: "Gagal menyimpan jenis pelanggaran" },
      { status: 500 }
    );
  }
}

// DELETE /api/violations/types?id=... — Hapus aturan pelanggaran dari katalog
export async function DELETE(req: NextRequest) {
  try {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const appRole = (session.user as Record<string, unknown>)?.appRole as string | undefined;
    const portal = getPortalForRole(appRole || "");
    if (portal !== "/admin" && portal !== "/guru") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id")?.trim();
    if (!id) {
      return NextResponse.json(
        { error: "ID aturan pelanggaran wajib diisi" },
        { status: 400 }
      );
    }

    const [existingRule] = await db
      .select({
        id: violationTypes.id,
        kode: violationTypes.kode,
        namaPelanggaran: violationTypes.namaPelanggaran,
        poinDefault: violationTypes.poinDefault,
        isActive: violationTypes.isActive,
      })
      .from(violationTypes)
      .where(eq(violationTypes.id, id))
      .limit(1);

    if (!existingRule || existingRule.kode === THRESHOLDS_CONFIG_CODE || !existingRule.isActive) {
      return NextResponse.json(
        { error: "Aturan pelanggaran tidak ditemukan" },
        { status: 404 }
      );
    }

    const [usage] = await db
      .select({ total: count() })
      .from(studentViolations)
      .where(eq(studentViolations.violationTypeId, id));

    const usedCount = Number(usage?.total ?? 0);

    if (usedCount > 0) {
      await db
        .update(violationTypes)
        .set({ isActive: false })
        .where(eq(violationTypes.id, id));
    } else {
      await db.delete(violationTypes).where(eq(violationTypes.id, id));
    }

    await logActivity({
      userId: session.user.id,
      userName: session.user.name || "Pengelola Kesiswaan",
      userRole: appRole || "admin",
      action: "DELETE",
      module: "BUKU_POIN",
      targetId: existingRule.id,
      targetName: `${existingRule.kode} - ${existingRule.namaPelanggaran}`,
      description:
        usedCount > 0
          ? `Menghapus aturan pelanggaran ${existingRule.kode} (${existingRule.namaPelanggaran}) dari katalog aktif dengan tetap menjaga ${usedCount} riwayat siswa`
          : `Menghapus aturan pelanggaran ${existingRule.kode} (${existingRule.namaPelanggaran}) dari katalog`,
      details: {
        kode: existingRule.kode,
        poinDefault: existingRule.poinDefault,
        mode: usedCount > 0 ? "soft_delete" : "hard_delete",
        referencedViolations: usedCount,
      },
    });

    return NextResponse.json({
      success: true,
      mode: usedCount > 0 ? "soft_delete" : "hard_delete",
      message:
        usedCount > 0
          ? "Aturan dihapus dari katalog aktif (riwayat catatan siswa tetap terjaga)"
          : "Aturan pelanggaran berhasil dihapus",
    });
  } catch (error) {
    console.error("Error deleting violation type:", error);
    return NextResponse.json(
      { error: "Gagal menghapus aturan pelanggaran" },
      { status: 500 }
    );
  }
}

