import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import {
  studentStatementLetters,
  students,
  classes,
  academicYears,
} from "@/db/schema";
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
  statementLetterPostSchema,
} from "@/lib/api-validation";

// GET /api/violations/statements — Ambil arsip Surat Pernyataan & Pernyataan DO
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
        id: studentStatementLetters.id,
        studentId: studentStatementLetters.studentId,
        jenisPernyataan: studentStatementLetters.jenisPernyataan,
        tanggalSurat: studentStatementLetters.tanggalSurat,
        tempatTanggalLahir: studentStatementLetters.tempatTanggalLahir,
        tahunPelajaran: studentStatementLetters.tahunPelajaran,
        waliKelasNama: studentStatementLetters.waliKelasNama,
        diterbitkanOleh: studentStatementLetters.diterbitkanOleh,
        penerbitRole: studentStatementLetters.penerbitRole,
        catatan: studentStatementLetters.catatan,
        createdAt: studentStatementLetters.createdAt,
        namaSiswa: students.namaLengkap,
        nis: students.nis,
        kelas: students.kelas,
        jenisKelamin: students.jenisKelamin,
        waliKelasKelas: classes.waliKelas,
      })
      .from(studentStatementLetters)
      .innerJoin(students, eq(studentStatementLetters.studentId, students.id))
      .leftJoin(classes, eq(students.kelas, classes.namaKelas))
      .$dynamic();

    if (studentId) {
      query = query.where(eq(studentStatementLetters.studentId, studentId));
    }

    const [rows, roleLookup] = await Promise.all([
      query.orderBy(desc(studentStatementLetters.createdAt)),
      buildUserRoleLookupMap(),
    ]);

    const statements = rows.map((row) => ({
      id: row.id,
      studentId: row.studentId,
      jenisPernyataan: row.jenisPernyataan,
      tanggalSurat: row.tanggalSurat,
      tempatTanggalLahir: row.tempatTanggalLahir,
      tahunPelajaran: row.tahunPelajaran,
      waliKelasNama: row.waliKelasNama || row.waliKelasKelas || "",
      diterbitkanOleh: row.diterbitkanOleh,
      penerbitRole: resolveStoredOrInferredRole(
        row.penerbitRole,
        row.diterbitkanOleh,
        roleLookup,
        "statement_letter"
      ),
      catatan: row.catatan,
      createdAt: row.createdAt,
      namaSiswa: row.namaSiswa,
      nis: row.nis,
      kelas: row.kelas,
      jenisKelamin: row.jenisKelamin,
    }));

    return NextResponse.json({ statements });
  } catch (error) {
    console.error("Error fetching statement letters:", error);
    return NextResponse.json(
      { error: "Gagal mengambil arsip surat pernyataan" },
      { status: 500 }
    );
  }
}

// POST /api/violations/statements — Terbitkan Surat Pernyataan Pembinaan atau Pernyataan DO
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
      "statement_letter"
    );

    await ensureKesiswaanLettersTables();

    const parsed = await parseJsonBody(req, statementLetterPostSchema);
    if (!parsed.success) return parsed.response;

    const {
      studentId,
      jenisPernyataan,
      tanggalSurat,
      tempatTanggalLahir,
      tahunPelajaran,
      waliKelasNama,
      catatan,
    } = parsed.data;

    const [targetStudent] = await db
      .select({
        id: students.id,
        namaLengkap: students.namaLengkap,
        nis: students.nis,
        kelas: students.kelas,
        jenisKelamin: students.jenisKelamin,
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
      requireHeavySanctionAuthority: jenisPernyataan === "DO",
    });
    if (!scopeCheck.allowed) {
      return NextResponse.json({ error: scopeCheck.error }, { status: 403 });
    }

    const [classRow, activeYearRows] = await Promise.all([
      db
        .select({ waliKelas: classes.waliKelas })
        .from(classes)
        .where(eq(classes.namaKelas, targetStudent.kelas))
        .limit(1),
      db
        .select({ tahunAjaran: academicYears.tahunAjaran })
        .from(academicYears)
        .where(eq(academicYears.isActive, true))
        .limit(1),
    ]);

    const resolvedYear =
      tahunPelajaran?.trim() || activeYearRows[0]?.tahunAjaran || "2025/2026";
    const resolvedWaliKelas =
      waliKelasNama?.trim() || classRow[0]?.waliKelas?.trim() || "";
    const resolvedDate = tanggalSurat || getLocalIsoDate();
    const issuer = session.user.name || "Petugas Kesiswaan";

    const [inserted] = await db
      .insert(studentStatementLetters)
      .values({
        studentId,
        jenisPernyataan,
        tanggalSurat: resolvedDate,
        tempatTanggalLahir: tempatTanggalLahir?.trim() || null,
        tahunPelajaran: resolvedYear,
        waliKelasNama: resolvedWaliKelas || null,
        diterbitkanOleh: issuer,
        penerbitRole,
        catatan: catatan?.trim() || null,
      })
      .returning();

    const labelJenis =
      jenisPernyataan === "DO"
        ? "Surat Pernyataan Siap DO"
        : "Surat Pernyataan Pembinaan";

    await logActivity({
      userId: session.user.id,
      userName: issuer,
      userRole: appRole || "guru_bk",
      action: "APPROVE",
      module: "BUKU_POIN",
      targetId: studentId,
      targetName: targetStudent.namaLengkap,
      description: `Menerbitkan ${labelJenis} untuk siswa ${targetStudent.namaLengkap} (${targetStudent.kelas})`,
      details: {
        statementId: inserted.id,
        jenisPernyataan,
        tahunPelajaran: resolvedYear,
      },
    });

    return NextResponse.json(
      {
        success: true,
        message: `${labelJenis} berhasil diterbitkan`,
        statement: {
          ...inserted,
          namaSiswa: targetStudent.namaLengkap,
          nis: targetStudent.nis,
          kelas: targetStudent.kelas,
          jenisKelamin: targetStudent.jenisKelamin,
          waliKelasNama: resolvedWaliKelas,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Error creating statement letter:", error);
    return NextResponse.json(
      { error: "Gagal menerbitkan surat pernyataan" },
      { status: 500 }
    );
  }
}

// DELETE /api/violations/statements?id=... — Hapus arsip surat pernyataan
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

    await ensureKesiswaanLettersTables();

    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "ID surat wajib diisi" }, { status: 400 });
    }

    const [existing] = await db
      .select({
        id: studentStatementLetters.id,
        studentId: studentStatementLetters.studentId,
        jenisPernyataan: studentStatementLetters.jenisPernyataan,
        namaSiswa: students.namaLengkap,
        kelasSiswa: students.kelas,
      })
      .from(studentStatementLetters)
      .leftJoin(students, eq(studentStatementLetters.studentId, students.id))
      .where(eq(studentStatementLetters.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: "Arsip surat pernyataan tidak ditemukan" }, { status: 404 });
    }

    const scopeCheck = await checkKesiswaanScope(authCtx, existing.kelasSiswa, {
      requireHeavySanctionAuthority: existing.jenisPernyataan === "DO",
    });
    if (!scopeCheck.allowed) {
      return NextResponse.json({ error: scopeCheck.error }, { status: 403 });
    }

    await db
      .delete(studentStatementLetters)
      .where(eq(studentStatementLetters.id, id));

    await logActivity({
      userId: session.user.id,
      userName: session.user.name || "Petugas Kesiswaan",
      userRole: appRole || "guru_bk",
      action: "DELETE",
      module: "BUKU_POIN",
      targetId: existing.studentId,
      targetName: existing.namaSiswa || "Siswa",
      description: `Menghapus arsip ${
        existing.jenisPernyataan === "DO"
          ? "Surat Pernyataan Siap DO"
          : "Surat Pernyataan Pembinaan"
      } milik siswa ${existing.namaSiswa || "Siswa"}`,
      details: { statementId: existing.id },
    });

    return NextResponse.json({
      success: true,
      message: "Arsip surat pernyataan berhasil dihapus",
    });
  } catch (error) {
    console.error("Error deleting statement letter:", error);
    return NextResponse.json(
      { error: "Gagal menghapus arsip surat pernyataan" },
      { status: 500 }
    );
  }
}
