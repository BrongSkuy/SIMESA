import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { homeVisitLetters, students, classes } from "@/db/schema";
import { eq, desc } from "drizzle-orm";
import { ensureKesiswaanLettersTables } from "@/lib/letters-db";
import { logActivity } from "@/lib/audit-server";
import {
  checkKesiswaanScope,
  getRequestAuth,
  getRequestIp,
} from "@/lib/rbac-server";
import { getLocalIsoDate } from "@/lib/counseling";
import { resolveDocumentCreatorRole } from "@/lib/document-signer";
import {
  buildUserRoleLookupMap,
  resolveStoredOrInferredRole,
} from "@/lib/document-signer-server";
import {
  parseJsonBody,
  homeVisitCreateSchema,
  homeVisitPatchSchema,
} from "@/lib/api-validation";

// GET /api/counseling/home-visits — Ambil daftar Laporan Kunjungan Rumah (Home Visit)
export async function GET(req: NextRequest) {
  try {
    const authCtx = await getRequestAuth();
    if (!authCtx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!authCtx.access.canViewCounseling && !authCtx.access.canViewViolations) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    await ensureKesiswaanLettersTables();

    const { searchParams } = new URL(req.url);
    const studentId = searchParams.get("studentId") || undefined;
    const kelas = searchParams.get("kelas") || undefined;
    const statusKunjungan = searchParams.get("statusKunjungan") || undefined;

    const [rows, roleLookup] = await Promise.all([
      db
        .select({
          id: homeVisitLetters.id,
          studentId: homeVisitLetters.studentId,
          tanggal: homeVisitLetters.tanggal,
          namaOrangTua: homeVisitLetters.namaOrangTua,
          pekerjaanOrangTua: homeVisitLetters.pekerjaanOrangTua,
          alamatRumah: homeVisitLetters.alamatRumah,
          teleponOrangTua: homeVisitLetters.teleponOrangTua,
          tujuanKunjungan: homeVisitLetters.tujuanKunjungan,
          hasilWawancara: homeVisitLetters.hasilWawancara,
          kesimpulan: homeVisitLetters.kesimpulan,
          waliKelasNama: homeVisitLetters.waliKelasNama,
          statusKunjungan: homeVisitLetters.statusKunjungan,
          dibuatOleh: homeVisitLetters.dibuatOleh,
          dibuatOlehRole: homeVisitLetters.dibuatOlehRole,
          createdAt: homeVisitLetters.createdAt,
          studentName: students.namaLengkap,
          studentNis: students.nis,
          studentKelas: students.kelas,
          waliKelasKelas: classes.waliKelas,
        })
        .from(homeVisitLetters)
        .innerJoin(students, eq(homeVisitLetters.studentId, students.id))
        .leftJoin(classes, eq(students.kelas, classes.namaKelas))
        .orderBy(desc(homeVisitLetters.tanggal), desc(homeVisitLetters.createdAt)),
      buildUserRoleLookupMap(),
    ]);

    const filtered = rows
      .filter((row) => {
        if (studentId && row.studentId !== studentId) return false;
        if (kelas && kelas !== "all" && row.studentKelas !== kelas) return false;
        if (
          statusKunjungan &&
          statusKunjungan !== "all" &&
          row.statusKunjungan !== statusKunjungan
        ) {
          return false;
        }
        return true;
      })
      .map((row) => ({
        id: row.id,
        studentId: row.studentId,
        tanggal: row.tanggal,
        namaOrangTua: row.namaOrangTua,
        pekerjaanOrangTua: row.pekerjaanOrangTua,
        alamatRumah: row.alamatRumah,
        teleponOrangTua: row.teleponOrangTua,
        tujuanKunjungan: row.tujuanKunjungan,
        hasilWawancara: row.hasilWawancara,
        kesimpulan: row.kesimpulan,
        waliKelasNama: row.waliKelasNama || row.waliKelasKelas || "",
        statusKunjungan: row.statusKunjungan,
        dibuatOleh: row.dibuatOleh,
        dibuatOlehRole: resolveStoredOrInferredRole(
          row.dibuatOlehRole,
          row.dibuatOleh,
          roleLookup,
          "home_visit"
        ),
        createdAt: row.createdAt,
        studentName: row.studentName,
        studentNis: row.studentNis,
        studentKelas: row.studentKelas,
      }));

    return NextResponse.json(filtered);
  } catch (error) {
    console.error("Error fetching home visits:", error);
    return NextResponse.json(
      { error: "Gagal mengambil data kunjungan rumah" },
      { status: 500 }
    );
  }
}

// POST /api/counseling/home-visits — Buat jadwal / blangko / laporan Kunjungan Rumah
export async function POST(req: NextRequest) {
  try {
    const authCtx = await getRequestAuth();
    if (!authCtx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!authCtx.access.canManageCounseling && !authCtx.access.canManageViolations) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const { session, primaryRole, allRoles } = authCtx;
    const appRole = primaryRole.toLowerCase();
    const dibuatOlehRole = resolveDocumentCreatorRole(
      primaryRole,
      allRoles,
      "home_visit"
    );

    await ensureKesiswaanLettersTables();

    const parsed = await parseJsonBody(req, homeVisitCreateSchema);
    if (!parsed.success) return parsed.response;

    const {
      studentId,
      tanggal,
      namaOrangTua,
      pekerjaanOrangTua,
      alamatRumah,
      teleponOrangTua,
      tujuanKunjungan,
      hasilWawancara,
      kesimpulan,
      waliKelasNama,
      statusKunjungan,
    } = parsed.data;

    const [targetStudent] = await db
      .select({
        id: students.id,
        namaLengkap: students.namaLengkap,
        nis: students.nis,
        kelas: students.kelas,
      })
      .from(students)
      .where(eq(students.id, studentId))
      .limit(1);

    if (!targetStudent) {
      return NextResponse.json(
        { error: "Data siswa tidak ditemukan" },
        { status: 404 }
      );
    }

    const scopeCheck = await checkKesiswaanScope(authCtx, targetStudent.kelas, {
      allowGuruPiket: false,
    });
    if (!scopeCheck.allowed) {
      return NextResponse.json({ error: scopeCheck.error }, { status: 403 });
    }

    const [classRow] = await db
      .select({ waliKelas: classes.waliKelas })
      .from(classes)
      .where(eq(classes.namaKelas, targetStudent.kelas))
      .limit(1);

    const resolvedWaliKelas =
      waliKelasNama?.trim() || classRow?.waliKelas?.trim() || "";
    const resolvedDate = tanggal || getLocalIsoDate();
    const resolvedStatus =
      statusKunjungan ||
      (hasilWawancara?.trim() || kesimpulan?.trim() ? "Terlaksana" : "Dijadwalkan");
    const creator = session.user.name || "Petugas BK";

    const [created] = await db
      .insert(homeVisitLetters)
      .values({
        studentId,
        tanggal: resolvedDate,
        namaOrangTua: namaOrangTua?.trim() || null,
        pekerjaanOrangTua: pekerjaanOrangTua?.trim() || null,
        alamatRumah: alamatRumah?.trim() || null,
        teleponOrangTua: teleponOrangTua?.trim() || null,
        tujuanKunjungan: tujuanKunjungan?.trim() || null,
        hasilWawancara: hasilWawancara?.trim() || null,
        kesimpulan: kesimpulan?.trim() || null,
        waliKelasNama: resolvedWaliKelas || null,
        statusKunjungan: resolvedStatus,
        dibuatOleh: creator,
        dibuatOlehRole,
      })
      .returning();

    await logActivity({
      userId: session.user.id,
      userName: creator,
      userRole: appRole || "guru_bk",
      action: "CREATE",
      module: "KONSELING_BK",
      targetId: studentId,
      targetName: targetStudent.namaLengkap,
      description: `Mencatat Laporan Kunjungan Rumah (${resolvedStatus}) untuk siswa ${targetStudent.namaLengkap} (${targetStudent.kelas})`,
      details: {
        homeVisitId: created.id,
        tanggal: resolvedDate,
        statusKunjungan: resolvedStatus,
      },
    });

    return NextResponse.json(
      {
        ...created,
        studentName: targetStudent.namaLengkap,
        studentNis: targetStudent.nis,
        studentKelas: targetStudent.kelas,
        waliKelasNama: resolvedWaliKelas,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Error creating home visit:", error);
    return NextResponse.json(
      { error: "Gagal menyimpan laporan kunjungan rumah" },
      { status: 500 }
    );
  }
}

// PATCH /api/counseling/home-visits — Perbarui hasil wawancara, kesimpulan, atau status kunjungan
export async function PATCH(req: NextRequest) {
  try {
    const authCtx = await getRequestAuth();
    if (!authCtx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!authCtx.access.canManageCounseling && !authCtx.access.canManageViolations) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const { session, primaryRole } = authCtx;
    const appRole = primaryRole.toLowerCase();

    await ensureKesiswaanLettersTables();

    const parsed = await parseJsonBody(req, homeVisitPatchSchema);
    if (!parsed.success) return parsed.response;

    const { id, ...fields } = parsed.data;

    const [existing] = await db
      .select({
        id: homeVisitLetters.id,
        studentId: homeVisitLetters.studentId,
        studentName: students.namaLengkap,
        studentNis: students.nis,
        studentKelas: students.kelas,
        waliKelasKelas: classes.waliKelas,
      })
      .from(homeVisitLetters)
      .leftJoin(students, eq(homeVisitLetters.studentId, students.id))
      .leftJoin(classes, eq(students.kelas, classes.namaKelas))
      .where(eq(homeVisitLetters.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: "Data kunjungan rumah tidak ditemukan" },
        { status: 404 }
      );
    }

    const scopeCheck = await checkKesiswaanScope(authCtx, existing.studentKelas, {
      allowGuruPiket: false,
    });
    if (!scopeCheck.allowed) {
      return NextResponse.json({ error: scopeCheck.error }, { status: 403 });
    }

    const updatePayload: Record<string, unknown> = {};
    if (fields.tanggal !== undefined) updatePayload.tanggal = fields.tanggal;
    if (fields.namaOrangTua !== undefined) updatePayload.namaOrangTua = fields.namaOrangTua || null;
    if (fields.pekerjaanOrangTua !== undefined) updatePayload.pekerjaanOrangTua = fields.pekerjaanOrangTua || null;
    if (fields.alamatRumah !== undefined) updatePayload.alamatRumah = fields.alamatRumah || null;
    if (fields.teleponOrangTua !== undefined) updatePayload.teleponOrangTua = fields.teleponOrangTua || null;
    if (fields.tujuanKunjungan !== undefined) updatePayload.tujuanKunjungan = fields.tujuanKunjungan || null;
    if (fields.hasilWawancara !== undefined) updatePayload.hasilWawancara = fields.hasilWawancara || null;
    if (fields.kesimpulan !== undefined) updatePayload.kesimpulan = fields.kesimpulan || null;
    if (fields.waliKelasNama !== undefined) updatePayload.waliKelasNama = fields.waliKelasNama || null;
    if (fields.statusKunjungan !== undefined) updatePayload.statusKunjungan = fields.statusKunjungan;

    if (Object.keys(updatePayload).length === 0) {
      return NextResponse.json(
        { error: "Tidak ada data kunjungan rumah yang diperbarui" },
        { status: 400 }
      );
    }

    const [updated] = await db
      .update(homeVisitLetters)
      .set(updatePayload)
      .where(eq(homeVisitLetters.id, id))
      .returning();

    const roleLookup = await buildUserRoleLookupMap();

    await logActivity({
      userId: session.user.id,
      userName: session.user.name || "Petugas BK",
      userRole: appRole || "guru_bk",
      action: "UPDATE",
      module: "KONSELING_BK",
      targetId: existing.studentId,
      targetName: existing.studentName || "Siswa",
      description: `Memperbarui Laporan Kunjungan Rumah siswa ${existing.studentName || "Siswa"}`,
      details: { homeVisitId: id, statusKunjungan: updated.statusKunjungan },
      ipAddress: getRequestIp(authCtx.reqHeaders),
    });

    return NextResponse.json({
      ...updated,
      dibuatOlehRole: resolveStoredOrInferredRole(
        updated.dibuatOlehRole,
        updated.dibuatOleh,
        roleLookup,
        "home_visit"
      ),
      waliKelasNama: updated.waliKelasNama || existing.waliKelasKelas || "",
      studentName: existing.studentName,
      studentNis: existing.studentNis,
      studentKelas: existing.studentKelas,
    });
  } catch (error) {
    console.error("Error updating home visit:", error);
    return NextResponse.json(
      { error: "Gagal memperbarui laporan kunjungan rumah" },
      { status: 500 }
    );
  }
}

// DELETE /api/counseling/home-visits?id=... — Hapus laporan kunjungan rumah
export async function DELETE(req: NextRequest) {
  try {
    const authCtx = await getRequestAuth();
    if (!authCtx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!authCtx.access.canManageCounseling && !authCtx.access.canManageViolations) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const { session, primaryRole } = authCtx;
    const appRole = primaryRole.toLowerCase();

    await ensureKesiswaanLettersTables();

    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "ID kunjungan wajib diisi" }, { status: 400 });
    }

    const [existing] = await db
      .select({
        id: homeVisitLetters.id,
        studentId: homeVisitLetters.studentId,
        studentName: students.namaLengkap,
        studentKelas: students.kelas,
      })
      .from(homeVisitLetters)
      .leftJoin(students, eq(homeVisitLetters.studentId, students.id))
      .where(eq(homeVisitLetters.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: "Data kunjungan rumah tidak ditemukan" },
        { status: 404 }
      );
    }

    const scopeCheck = await checkKesiswaanScope(authCtx, existing.studentKelas, {
      allowGuruPiket: false,
    });
    if (!scopeCheck.allowed) {
      return NextResponse.json({ error: scopeCheck.error }, { status: 403 });
    }

    await db.delete(homeVisitLetters).where(eq(homeVisitLetters.id, id));

    await logActivity({
      userId: session.user.id,
      userName: session.user.name || "Petugas BK",
      userRole: appRole || "guru_bk",
      action: "DELETE",
      module: "KONSELING_BK",
      targetId: existing.studentId,
      targetName: existing.studentName || "Siswa",
      description: `Menghapus arsip Laporan Kunjungan Rumah siswa ${existing.studentName || "Siswa"}`,
      details: { homeVisitId: id },
    });

    return NextResponse.json({
      success: true,
      message: "Arsip laporan kunjungan rumah berhasil dihapus",
    });
  } catch (error) {
    console.error("Error deleting home visit:", error);
    return NextResponse.json(
      { error: "Gagal menghapus arsip kunjungan rumah" },
      { status: 500 }
    );
  }
}
