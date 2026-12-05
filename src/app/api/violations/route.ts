import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import {
  studentViolations,
  violationTypes,
  students,
  academicYears,
} from "@/db/schema";
import { eq, desc, and, like, or, type SQL } from "drizzle-orm";
import { getClassDisciplineSummary } from "@/lib/violations-server";
import { ensureSpkDisciplineSchema } from "@/lib/spk-discipline-db";
import { syncPublishedSpkSnapshotIfActive } from "@/lib/spk";
import { getLocalIsoDate } from "@/lib/counseling";
import { DEFAULT_PERIODE } from "@/lib/utils";
import { logActivity } from "@/lib/audit-server";
import { checkKesiswaanScope, getRequestAuth } from "@/lib/rbac-server";
import { parseJsonBody, violationCreateSchema } from "@/lib/api-validation";

// GET /api/violations — List violations with filters or class summary
export async function GET(req: NextRequest) {
  try {
    const authCtx = await getRequestAuth();
    if (!authCtx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!authCtx.access.canViewViolations) {
      return NextResponse.json(
        { error: "Akses ditolak. Data pelanggaran hanya untuk petugas kesiswaan, wali kelas, dan manajemen." },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(req.url);
    const kelas = searchParams.get("kelas") || undefined;
    const mode = searchParams.get("mode"); // "summary" | "list"
    const studentId = searchParams.get("studentId") || undefined;
    const kategori = searchParams.get("kategori") || undefined;
    const status = searchParams.get("status") || undefined;
    const search = searchParams.get("search") || undefined;

    // Jika meminta ringkasan per kelas (untuk tab matriks siswa & KPI)
    if (mode === "summary") {
      const summary = await getClassDisciplineSummary(kelas);
      return NextResponse.json(summary);
    }

    // Default: List riwayat pelanggaran pada periode aktif
    await ensureSpkDisciplineSchema();
    const [activeYear] = await db
      .select()
      .from(academicYears)
      .where(eq(academicYears.isActive, true))
      .limit(1);
    const activePeriode = activeYear
      ? `${activeYear.tahunAjaran}-${activeYear.semester}`
      : DEFAULT_PERIODE;

    let baseQuery = db
      .select({
        id: studentViolations.id,
        studentId: studentViolations.studentId,
        violationTypeId: studentViolations.violationTypeId,
        reportedBy: studentViolations.reportedBy,
        tanggal: studentViolations.tanggal,
        poin: studentViolations.poin,
        lokasi: studentViolations.lokasi,
        keterangan: studentViolations.keterangan,
        status: studentViolations.status,
        tindakLanjut: studentViolations.tindakLanjut,
        createdAt: studentViolations.createdAt,
        // Dari students
        nis: students.nis,
        namaSiswa: students.namaLengkap,
        kelas: students.kelas,
        // Dari violation_types
        kodePelanggaran: violationTypes.kode,
        namaPelanggaran: violationTypes.namaPelanggaran,
        kategori: violationTypes.kategori,
        deskripsiSanksi: violationTypes.deskripsiSanksi,
      })
      .from(studentViolations)
      .innerJoin(students, eq(studentViolations.studentId, students.id))
      .innerJoin(violationTypes, eq(studentViolations.violationTypeId, violationTypes.id))
      .$dynamic();

    const conditions: SQL[] = [eq(studentViolations.periode, activePeriode)];

    if (kelas && kelas !== "all") {
      conditions.push(eq(students.kelas, kelas));
    }
    if (studentId) {
      conditions.push(eq(studentViolations.studentId, studentId));
    }
    if (kategori && kategori !== "all") {
      conditions.push(eq(violationTypes.kategori, kategori as "Ringan" | "Sedang" | "Berat"));
    }
    if (status && status !== "all") {
      conditions.push(eq(studentViolations.status, status as "Tercatat" | "Diproses BK" | "Selesai Dibina"));
    }
    if (search) {
      const s = `%${search}%`;
      const searchCond = or(
        like(students.namaLengkap, s),
        like(students.nis, s),
        like(violationTypes.namaPelanggaran, s),
        like(studentViolations.keterangan, s)
      );
      if (searchCond) conditions.push(searchCond);
    }

    if (conditions.length > 0) {
      baseQuery = baseQuery.where(and(...conditions));
    }

    const rows = await baseQuery.orderBy(
      desc(studentViolations.tanggal),
      desc(studentViolations.createdAt)
    );

    return NextResponse.json({ violations: rows });
  } catch (error) {
    console.error("Error fetching violations:", error);
    return NextResponse.json(
      { error: "Gagal mengambil data pelanggaran" },
      { status: 500 }
    );
  }
}

// POST /api/violations — Catat pelanggaran baru siswa
export async function POST(req: NextRequest) {
  try {
    const authCtx = await getRequestAuth();
    if (!authCtx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!authCtx.access.canManageViolations) {
      return NextResponse.json(
        { error: "Akses ditolak. Anda tidak memiliki wewenang mencatat pelanggaran." },
        { status: 403 }
      );
    }
    const { session, primaryRole, reqHeaders } = authCtx;
    const appRole = primaryRole.toLowerCase();

    const parsed = await parseJsonBody(req, violationCreateSchema);
    if (!parsed.success) return parsed.response;
    const {
      studentId,
      violationTypeId,
      tanggal,
      poin,
      lokasi,
      keterangan,
      reportedByCustom,
    } = parsed.data;

    // Validasi keberadaan siswa & ruang lingkup kewenangan kelas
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

    const scopeCheck = await checkKesiswaanScope(authCtx, targetStudent.kelas);
    if (!scopeCheck.allowed) {
      return NextResponse.json({ error: scopeCheck.error }, { status: 403 });
    }

    // Cek master violation type
    const [vType] = await db
      .select()
      .from(violationTypes)
      .where(eq(violationTypes.id, violationTypeId))
      .limit(1);

    if (!vType || !vType.isActive) {
      return NextResponse.json(
        { error: "Jenis pelanggaran tidak valid" },
        { status: 404 }
      );
    }

    await ensureSpkDisciplineSchema();

    // Tentukan periode aktif untuk isolasi perhitungan SPK per semester
    const [activeYear] = await db
      .select()
      .from(academicYears)
      .where(eq(academicYears.isActive, true))
      .limit(1);
    const activePeriode = activeYear
      ? `${activeYear.tahunAjaran}-${activeYear.semester}`
      : DEFAULT_PERIODE;

    // Tentukan poin: jika diinput manual pakai input, jika tidak pakai poinDefault
    const realPoint = typeof poin === "number" && poin >= 0 ? poin : vType.poinDefault;
    const realDate = tanggal || getLocalIsoDate();
    const reporterName = reportedByCustom || session.user.name || "Petugas Tata Tertib";

    const [inserted] = await db
      .insert(studentViolations)
      .values({
        studentId,
        violationTypeId,
        reportedBy: reporterName,
        tanggal: realDate,
        poin: realPoint,
        lokasi: lokasi || "Lingkungan Sekolah",
        keterangan: keterangan || "",
        status: "Tercatat",
        periode: activePeriode,
      })
      .returning();

    await syncPublishedSpkSnapshotIfActive(activePeriode);

    const ipAddress =
      reqHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      reqHeaders.get("x-real-ip") ||
      "127.0.0.1";

    await logActivity({
      userId: session.user.id,
      userName: session.user.name || "Guru",
      userRole: appRole || "guru",
      action: "CREATE",
      module: "BUKU_POIN",
      targetId: studentId,
      targetName: targetStudent?.namaLengkap || "Siswa",
      description: `Mencatat pelanggaran tata tertib (${vType.namaPelanggaran}, ${realPoint} poin) untuk siswa ${targetStudent?.namaLengkap || "Siswa"}`,
      details: {
        violationId: inserted.id,
        kodePelanggaran: vType.kode,
        namaPelanggaran: vType.namaPelanggaran,
        poin: realPoint,
        lokasi: lokasi || "Lingkungan Sekolah",
      },
      ipAddress,
    });

    return NextResponse.json({
      success: true,
      message: "Catatan pelanggaran berhasil disimpan",
      violation: inserted,
    });
  } catch (error) {
    console.error("Error creating violation:", error);
    return NextResponse.json(
      { error: "Gagal menyimpan catatan pelanggaran" },
      { status: 500 }
    );
  }
}

