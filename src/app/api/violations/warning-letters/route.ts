import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import {
  warningLetters,
  students,
  studentViolations,
  classes,
} from "@/db/schema";
import { eq, desc } from "drizzle-orm";
import {
  suggestNextWarningLetterNumber,
  calculateActiveViolationPoints,
  serializeWarningLetterMetadata,
  parseWarningLetterMetadata,
} from "@/lib/violations";
import { logActivity } from "@/lib/audit-server";
import {
  checkKesiswaanScope,
  getRequestAuth,
  getRequestIp,
} from "@/lib/rbac-server";
import { getLocalIsoDate } from "@/lib/counseling";
import { ensureKesiswaanLettersTables } from "@/lib/letters-db";
import { resolveDocumentCreatorRole } from "@/lib/document-signer";
import {
  buildUserRoleLookupMap,
  resolveStoredOrInferredRole,
} from "@/lib/document-signer-server";
import {
  parseJsonBody,
  warningLetterPostSchema,
  warningLetterPatchSchema,
} from "@/lib/api-validation";

// GET /api/violations/warning-letters — Ambil riwayat surat peringatan
export async function GET(req: NextRequest) {
  try {
    const authCtx = await getRequestAuth();
    if (!authCtx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!authCtx.access.canViewViolations) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    await ensureKesiswaanLettersTables();

    const { searchParams } = new URL(req.url);
    const studentId = searchParams.get("studentId");

    let query = db
      .select({
        id: warningLetters.id,
        studentId: warningLetters.studentId,
        nomorSurat: warningLetters.nomorSurat,
        tingkatSp: warningLetters.tingkatSp,
        totalPoinSaatSp: warningLetters.totalPoinSaatSp,
        tanggalTerbit: warningLetters.tanggalTerbit,
        diterbitkanOleh: warningLetters.diterbitkanOleh,
        penerbitRole: warningLetters.penerbitRole,
        statusPanggilan: warningLetters.statusPanggilan,
        catatanMediasi: warningLetters.catatanMediasi,
        createdAt: warningLetters.createdAt,
        namaSiswa: students.namaLengkap,
        nis: students.nis,
        kelas: students.kelas,
        waliKelasKelas: classes.waliKelas,
      })
      .from(warningLetters)
      .innerJoin(students, eq(warningLetters.studentId, students.id))
      .leftJoin(classes, eq(students.kelas, classes.namaKelas))
      .$dynamic();

    if (studentId) {
      query = query.where(eq(warningLetters.studentId, studentId));
    }

    const [rows, roleLookup] = await Promise.all([
      query.orderBy(desc(warningLetters.createdAt)),
      buildUserRoleLookupMap(),
    ]);

    const enriched = rows.map((row) => {
      const meta = parseWarningLetterMetadata(row.catatanMediasi);
      return {
        ...row,
        penerbitRole: resolveStoredOrInferredRole(
          row.penerbitRole,
          row.diterbitkanOleh,
          roleLookup,
          "warning_letter"
        ),
        waliKelasNama: meta.waliKelasNama || row.waliKelasKelas || "",
        meta,
      };
    });

    return NextResponse.json({ letters: enriched });
  } catch (error) {
    console.error("Error fetching warning letters:", error);
    return NextResponse.json(
      { error: "Gagal mengambil data surat peringatan" },
      { status: 500 }
    );
  }
}

// POST /api/violations/warning-letters — Terbitkan Surat Peringatan (SP 1, 2, 3)
export async function POST(req: NextRequest) {
  try {
    const authCtx = await getRequestAuth();
    if (!authCtx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!authCtx.access.canManageViolations) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const { session, primaryRole, allRoles } = authCtx;
    const appRole = primaryRole.toLowerCase();
    const penerbitRole = resolveDocumentCreatorRole(
      primaryRole,
      allRoles,
      "warning_letter"
    );

    await ensureKesiswaanLettersTables();

    const parsed = await parseJsonBody(req, warningLetterPostSchema);
    if (!parsed.success) return parsed.response;
    const {
      studentId,
      tingkatSp,
      tanggalTerbit,
      nomorSuratCustom,
      statusPanggilan,
      catatanMediasi,
      jenisPelanggaran,
      tingkatPelanggaran,
      tanggalSp1,
      tanggalSp2,
      tanggalEfektifKeluar,
      waliKelasNama,
    } = parsed.data;
    const parsedTingkat = tingkatSp;

    const [targetStudent] = await db
      .select({
        id: students.id,
        namaLengkap: students.namaLengkap,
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
      requireHeavySanctionAuthority: parsedTingkat === 3,
    });
    if (!scopeCheck.allowed) {
      return NextResponse.json({ error: scopeCheck.error }, { status: 403 });
    }

    const [violations, existingLetters, classRow] = await Promise.all([
      db
        .select({ poin: studentViolations.poin, status: studentViolations.status })
        .from(studentViolations)
        .where(eq(studentViolations.studentId, studentId)),
      db
        .select({
          id: warningLetters.id,
          studentId: warningLetters.studentId,
          nomorSurat: warningLetters.nomorSurat,
          tingkatSp: warningLetters.tingkatSp,
          tanggalTerbit: warningLetters.tanggalTerbit,
        })
        .from(warningLetters),
      db
        .select({ waliKelas: classes.waliKelas })
        .from(classes)
        .where(eq(classes.namaKelas, targetStudent.kelas))
        .limit(1),
    ]);

    const totalPoints = calculateActiveViolationPoints(violations);
    const dateStr = tanggalTerbit || getLocalIsoDate();

    const realNomor = (
      nomorSuratCustom?.trim() ||
      suggestNextWarningLetterNumber(existingLetters, parsedTingkat, dateStr)
    ).trim();

    // Validasi anti-duplikat nomor surat
    const duplicate = existingLetters.find(
      (item) => item.nomorSurat.trim().toLowerCase() === realNomor.toLowerCase()
    );
    if (duplicate) {
      return NextResponse.json(
        {
          error: `Nomor surat "${realNomor}" sudah terdaftar. Silakan sesuaikan nomor surat agar tidak ganda.`,
        },
        { status: 409 }
      );
    }

    // Untuk SP 3, otomatis tarik tanggal SP 1 & SP 2 sebelumnya bila tidak diisi manual
    let resolvedTanggalSp1 = tanggalSp1?.trim() || "";
    let resolvedTanggalSp2 = tanggalSp2?.trim() || "";
    if (parsedTingkat === 3) {
      const studentPrevLetters = existingLetters.filter(
        (l) => l.studentId === studentId
      );
      if (!resolvedTanggalSp1) {
        const prevSp1 = studentPrevLetters.find((l) => l.tingkatSp === 1);
        if (prevSp1?.tanggalTerbit) resolvedTanggalSp1 = prevSp1.tanggalTerbit;
      }
      if (!resolvedTanggalSp2) {
        const prevSp2 = studentPrevLetters.find((l) => l.tingkatSp === 2);
        if (prevSp2?.tanggalTerbit) resolvedTanggalSp2 = prevSp2.tanggalTerbit;
      }
    }

    const resolvedWaliKelas =
      waliKelasNama?.trim() || classRow[0]?.waliKelas?.trim() || "";

    const serializedCatatan = serializeWarningLetterMetadata({
      catatan: catatanMediasi,
      jenisPelanggaran,
      tingkatPelanggaran,
      tanggalSp1: resolvedTanggalSp1 || undefined,
      tanggalSp2: resolvedTanggalSp2 || undefined,
      tanggalEfektifKeluar: tanggalEfektifKeluar || (parsedTingkat === 3 ? dateStr : undefined),
      waliKelasNama: resolvedWaliKelas || undefined,
    });

    const issuer = session.user.name || "Guru Bimbingan Konseling (BK)";

    const [inserted] = await db
      .insert(warningLetters)
      .values({
        studentId,
        nomorSurat: realNomor,
        tingkatSp: parsedTingkat,
        totalPoinSaatSp: totalPoints,
        tanggalTerbit: dateStr,
        diterbitkanOleh: issuer,
        penerbitRole,
        statusPanggilan: statusPanggilan || "Menunggu Panggilan",
        catatanMediasi: serializedCatatan,
      })
      .returning();

    await logActivity({
      userId: session.user.id,
      userName: session.user.name || "Guru BK",
      userRole: appRole || "guru_bk",
      action: "APPROVE",
      module: "BUKU_POIN",
      targetId: studentId,
      targetName: targetStudent.namaLengkap || "Siswa",
      description: `Menerbitkan Surat Peringatan (SP ${parsedTingkat}) Nomor ${realNomor} untuk siswa ${targetStudent.namaLengkap || "Siswa"}`,
      details: {
        letterId: inserted.id,
        nomorSurat: realNomor,
        tingkatSp: parsedTingkat,
        totalPoinSaatSp: totalPoints,
      },
    });

    return NextResponse.json(
      {
        success: true,
        message: `Surat Peringatan ${parsedTingkat} berhasil diterbitkan`,
        letter: {
          ...inserted,
          waliKelasNama: resolvedWaliKelas,
          meta: parseWarningLetterMetadata(inserted.catatanMediasi),
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Error issuing warning letter:", error);
    return NextResponse.json(
      { error: "Gagal menerbitkan surat peringatan" },
      { status: 500 }
    );
  }
}

// PATCH /api/violations/warning-letters — Perbarui status panggilan orang tua pada SP
export async function PATCH(req: NextRequest) {
  try {
    const authCtx = await getRequestAuth();
    if (!authCtx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!authCtx.access.canManageViolations) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const { session, primaryRole } = authCtx;
    const appRole = primaryRole.toLowerCase();

    const parsed = await parseJsonBody(req, warningLetterPatchSchema);
    if (!parsed.success) return parsed.response;
    const { id, statusPanggilan } = parsed.data;

    await ensureKesiswaanLettersTables();

    const [existing] = await db
      .select({
        id: warningLetters.id,
        studentId: warningLetters.studentId,
        nomorSurat: warningLetters.nomorSurat,
        tingkatSp: warningLetters.tingkatSp,
        statusPanggilan: warningLetters.statusPanggilan,
        namaSiswa: students.namaLengkap,
        kelasSiswa: students.kelas,
      })
      .from(warningLetters)
      .leftJoin(students, eq(warningLetters.studentId, students.id))
      .where(eq(warningLetters.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: "Data surat peringatan tidak ditemukan" },
        { status: 404 }
      );
    }

    const scopeCheck = await checkKesiswaanScope(authCtx, existing.kelasSiswa, {
      requireHeavySanctionAuthority: existing.tingkatSp === 3,
    });
    if (!scopeCheck.allowed) {
      return NextResponse.json({ error: scopeCheck.error }, { status: 403 });
    }

    const [updated] = await db
      .update(warningLetters)
      .set({ statusPanggilan })
      .where(eq(warningLetters.id, id))
      .returning();

    await logActivity({
      userId: session.user.id,
      userName: session.user.name || "Guru BK",
      userRole: appRole || "guru_bk",
      action: "UPDATE",
      module: "BUKU_POIN",
      targetId: existing.studentId,
      targetName: existing.namaSiswa || "Siswa",
      description: `Memperbarui status panggilan SP ${existing.tingkatSp} (${existing.nomorSurat}) milik siswa ${existing.namaSiswa || "Siswa"} menjadi ${statusPanggilan}`,
      details: {
        letterId: existing.id,
        nomorSurat: existing.nomorSurat,
        previousStatus: existing.statusPanggilan,
        newStatus: statusPanggilan,
      },
    });

    return NextResponse.json({
      success: true,
      message: `Status panggilan diperbarui menjadi ${statusPanggilan}`,
      letter: updated,
    });
  } catch (error) {
    console.error("Error updating warning letter status:", error);
    return NextResponse.json(
      { error: "Gagal memperbarui status panggilan surat peringatan" },
      { status: 500 }
    );
  }
}

// DELETE /api/violations/warning-letters?id=... — Hapus arsip SP bila salah input
export async function DELETE(req: NextRequest) {
  try {
    const authCtx = await getRequestAuth();
    if (!authCtx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!authCtx.access.canManageViolations) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const { session, primaryRole } = authCtx;
    const appRole = primaryRole.toLowerCase();

    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "ID surat wajib diisi" }, { status: 400 });
    }

    await ensureKesiswaanLettersTables();

    const [existing] = await db
      .select({
        id: warningLetters.id,
        studentId: warningLetters.studentId,
        nomorSurat: warningLetters.nomorSurat,
        tingkatSp: warningLetters.tingkatSp,
        namaSiswa: students.namaLengkap,
        kelasSiswa: students.kelas,
      })
      .from(warningLetters)
      .leftJoin(students, eq(warningLetters.studentId, students.id))
      .where(eq(warningLetters.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: "Data surat tidak ditemukan" }, { status: 404 });
    }

    const scopeCheck = await checkKesiswaanScope(authCtx, existing.kelasSiswa, {
      requireHeavySanctionAuthority: existing.tingkatSp === 3,
    });
    if (!scopeCheck.allowed) {
      return NextResponse.json({ error: scopeCheck.error }, { status: 403 });
    }

    await db.delete(warningLetters).where(eq(warningLetters.id, id));

    await logActivity({
      userId: session.user.id,
      userName: session.user.name || "Guru BK",
      userRole: appRole || "guru_bk",
      action: "DELETE",
      module: "BUKU_POIN",
      targetId: existing.studentId,
      targetName: existing.namaSiswa || "Siswa",
      description: `Menghapus arsip Surat Peringatan (SP ${existing.tingkatSp}) Nomor ${existing.nomorSurat} milik siswa ${existing.namaSiswa || "Siswa"}`,
      details: { letterId: existing.id, nomorSurat: existing.nomorSurat },
    });

    return NextResponse.json({ success: true, message: "Arsip surat peringatan berhasil dihapus" });
  } catch (error) {
    console.error("Error deleting warning letter:", error);
    return NextResponse.json(
      { error: "Gagal menghapus arsip surat peringatan" },
      { status: 500 }
    );
  }
}
