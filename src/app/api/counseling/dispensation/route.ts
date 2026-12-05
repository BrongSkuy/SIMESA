import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { students } from "@/db/schema";
import { eq } from "drizzle-orm";
import {
  getDispensationLetters,
  createDispensationLetter,
  updateDispensationLetter,
  deleteDispensationLetter,
} from "@/lib/counseling-server";
import { logActivity } from "@/lib/audit-server";
import { getRequestAuth, getRequestIp } from "@/lib/rbac-server";
import { getLocalIsoDate } from "@/lib/counseling";
import { resolveDocumentCreatorRole } from "@/lib/document-signer";
import {
  parseJsonBody,
  dispensationCreateSchema,
  dispensationPatchSchema,
} from "@/lib/api-validation";

// GET /api/counseling/dispensation — Mengambil daftar surat dispensasi kelas
export async function GET(req: NextRequest) {
  try {
    const authCtx = await getRequestAuth();
    if (!authCtx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const canAccessDispensations =
      authCtx.access.canViewCounseling ||
      authCtx.allRoles.includes("GURU_PIKET");
    if (!canAccessDispensations) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const studentId = searchParams.get("studentId") || undefined;
    const kelas = searchParams.get("kelas") || undefined;
    const statusDispensasi = searchParams.get("statusDispensasi") || undefined;
    const tanggal = searchParams.get("tanggal") || undefined;

    const letters = await getDispensationLetters({
      studentId,
      kelas,
      statusDispensasi,
      tanggal,
    });

    return NextResponse.json(letters);
  } catch (error) {
    console.error("Error fetching dispensations:", error);
    return NextResponse.json(
      { error: "Gagal mengambil daftar surat dispensasi" },
      { status: 500 }
    );
  }
}

// POST /api/counseling/dispensation — Menerbitkan surat dispensasi kelas baru
export async function POST(req: NextRequest) {
  try {
    const authCtx = await getRequestAuth();
    if (!authCtx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const canManageDispensations =
      authCtx.access.canManageCounseling ||
      authCtx.allRoles.includes("GURU_PIKET");
    if (!canManageDispensations) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const { session, primaryRole, allRoles } = authCtx;
    const appRole = primaryRole.toLowerCase();
    const penerbitRole = resolveDocumentCreatorRole(
      primaryRole,
      allRoles,
      "dispensation"
    );

    const parsed = await parseJsonBody(req, dispensationCreateSchema);
    if (!parsed.success) return parsed.response;
    const {
      studentId,
      tanggal,
      jamMulai,
      jamSelesai,
      keperluan,
      keterangan,
      diterbitkanOlehCustom,
    } = parsed.data;

    const [targetStudent] = await db
      .select({ id: students.id, namaLengkap: students.namaLengkap })
      .from(students)
      .where(eq(students.id, studentId))
      .limit(1);

    if (!targetStudent) {
      return NextResponse.json(
        { error: "Data siswa tidak ditemukan" },
        { status: 404 }
      );
    }

    const diterbitkanOleh = diterbitkanOlehCustom || session.user.name || "Petugas BK";
    const realDate = tanggal || getLocalIsoDate();

    const created = await createDispensationLetter({
      studentId,
      tanggal: realDate,
      jamMulai,
      jamSelesai,
      keperluan,
      keterangan,
      diterbitkanOleh,
      penerbitRole,
    });

    await logActivity({
      userId: session.user.id,
      userName: session.user.name || "Petugas BK",
      userRole: appRole || "guru_bk",
      action: "APPROVE",
      module: "KONSELING_BK",
      targetId: studentId,
      targetName: targetStudent?.namaLengkap || "Siswa",
      description: `Menerbitkan Surat Dispensasi (${created.nomorSurat}) untuk siswa ${targetStudent?.namaLengkap || "Siswa"}`,
      details: {
        dispensationId: created.id,
        nomorSurat: created.nomorSurat,
        keperluan,
        jamMulai,
        jamSelesai,
      },
    });

    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    console.error("Error creating dispensation:", error);
    return NextResponse.json(
      { error: "Gagal menerbitkan surat dispensasi" },
      { status: 500 }
    );
  }
}

// PATCH /api/counseling/dispensation — Memperbarui status surat dispensasi
export async function PATCH(req: NextRequest) {
  try {
    const authCtx = await getRequestAuth();
    if (!authCtx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const canManageDispensations =
      authCtx.access.canManageCounseling ||
      authCtx.allRoles.includes("GURU_PIKET");
    if (!canManageDispensations) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const { session, primaryRole } = authCtx;
    const appRole = primaryRole.toLowerCase();

    const parsed = await parseJsonBody(req, dispensationPatchSchema);
    if (!parsed.success) return parsed.response;
    const { id, statusDispensasi, keterangan } = parsed.data;

    const updated = await updateDispensationLetter(id, {
      statusDispensasi,
      keterangan,
    });

    if (!updated) {
      return NextResponse.json(
        { error: "Surat dispensasi tidak ditemukan" },
        { status: 404 }
      );
    }

    await logActivity({
      userId: session.user.id,
      userName: session.user.name || "Petugas BK",
      userRole: appRole || "guru_bk",
      action: "UPDATE",
      module: "KONSELING_BK",
      targetId: updated.studentId,
      targetName: updated.nomorSurat,
      description: `Memperbarui status surat dispensasi ${updated.nomorSurat} menjadi ${statusDispensasi}`,
      details: { dispensationId: id, statusDispensasi },
      ipAddress: getRequestIp(authCtx.reqHeaders),
    });

    return NextResponse.json(updated);
  } catch (error) {
    console.error("Error updating dispensation:", error);
    return NextResponse.json(
      { error: "Gagal memperbarui status dispensasi" },
      { status: 500 }
    );
  }
}

// DELETE /api/counseling/dispensation?id=... — Menghapus surat dispensasi kelas
export async function DELETE(req: NextRequest) {
  try {
    const authCtx = await getRequestAuth();
    if (!authCtx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const canManageDispensations =
      authCtx.access.canManageCounseling ||
      authCtx.allRoles.includes("GURU_PIKET");
    if (!canManageDispensations) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const { session, primaryRole } = authCtx;
    const appRole = primaryRole.toLowerCase();

    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id")?.trim();
    if (!id) {
      return NextResponse.json(
        { error: "ID surat dispensasi wajib diisi" },
        { status: 400 }
      );
    }

    const deleted = await deleteDispensationLetter(id);
    if (!deleted) {
      return NextResponse.json(
        { error: "Surat dispensasi tidak ditemukan" },
        { status: 404 }
      );
    }

    await logActivity({
      userId: session.user.id,
      userName: session.user.name || "Petugas BK",
      userRole: appRole || "guru_bk",
      action: "DELETE",
      module: "KONSELING_BK",
      targetId: deleted.studentId,
      targetName: deleted.studentName || "Siswa",
      description: `Menghapus Surat Dispensasi (${deleted.nomorSurat}) milik siswa ${deleted.studentName || "Siswa"}`,
      details: {
        dispensationId: deleted.id,
        nomorSurat: deleted.nomorSurat,
        keperluan: deleted.keperluan,
      },
      ipAddress: getRequestIp(authCtx.reqHeaders),
    });

    return NextResponse.json({
      success: true,
      message: "Surat dispensasi berhasil dihapus",
    });
  } catch (error) {
    console.error("Error deleting dispensation:", error);
    return NextResponse.json(
      { error: "Gagal menghapus surat dispensasi" },
      { status: 500 }
    );
  }
}
