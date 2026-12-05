import { NextRequest, NextResponse } from "next/server";
import { getRequestAuth } from "@/lib/rbac-server";
import { resolveDocumentCreatorRole } from "@/lib/document-signer";
import { db } from "@/db";
import { students } from "@/db/schema";
import { eq, or } from "drizzle-orm";
import {
  getCounselingSessions,
  createCounselingSession,
} from "@/lib/counseling-server";
import {
  isPrivateCounselingSession,
  maskStudentName,
} from "@/lib/counseling";
import { logActivity } from "@/lib/audit-server";
import {
  parseJsonBody,
  counselingSessionCreateSchema,
} from "@/lib/api-validation";

// GET /api/counseling/sessions — Mengambil daftar riwayat sesi konseling
export async function GET(req: NextRequest) {
  try {
    const authCtx = await getRequestAuth();
    if (!authCtx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (!authCtx.access.canViewCounseling) {
      return NextResponse.json(
        { error: "Akses ditolak. Riwayat konseling hanya untuk Guru BK dan manajemen." },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search") || undefined;
    const kategori = searchParams.get("kategori") || undefined;
    const statusKasus = searchParams.get("statusKasus") || undefined;
    const kelas = searchParams.get("kelas") || undefined;
    const studentId = searchParams.get("studentId") || undefined;

    const sessions = await getCounselingSessions({
      search,
      kategori,
      statusKasus,
      kelas,
      studentId,
      canViewConfidential: authCtx.access.canViewConfidentialCounseling,
    });

    return NextResponse.json(sessions);
  } catch (error) {
    console.error("Error fetching counseling sessions:", error);
    return NextResponse.json(
      { error: "Gagal mengambil data sesi konseling" },
      { status: 500 }
    );
  }
}

// POST /api/counseling/sessions — Mencatat sesi konseling baru
export async function POST(req: NextRequest) {
  try {
    const authCtx = await getRequestAuth();
    if (!authCtx) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const { session, primaryRole, allRoles, access, reqHeaders } = authCtx;

    const parsed = await parseJsonBody(req, counselingSessionCreateSchema);
    if (!parsed.success) return parsed.response;
    const {
      studentId,
      tanggal,
      waktuMulai,
      waktuSelesai,
      kategori,
      jenisLayanan,
      tingkatKerahasiaan,
      pokokMasalah,
      pendekatanKonseling,
      hasilKonseling,
      tindakLanjut,
      statusKasus,
      counselorNameCustom,
      createDispensation,
    } = parsed.data;

    const username = (session.user as Record<string, unknown>)?.username as string | undefined;
    const isCounselor = access.canManageCounseling;
    const isStudent = !isCounselor && allRoles.includes("SISWA");

    if (!isCounselor && !isStudent) {
      return NextResponse.json(
        { error: "Akses ditolak. Hanya Guru BK atau Administrator yang dapat mencatat sesi konseling." },
        { status: 403 }
      );
    }

    let resolvedStudentId = studentId;
    if (isStudent) {
      const conditions = [eq(students.userId, session.user.id)];
      if (username) conditions.push(eq(students.nis, username));
      const [ownStudent] = await db
        .select({ id: students.id })
        .from(students)
        .where(conditions.length > 1 ? or(...conditions) : conditions[0])
        .limit(1);

      if (!ownStudent || (studentId && studentId !== ownStudent.id)) {
        return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      }
      resolvedStudentId = ownStudent.id;
    }

    const counselorId = isCounselor
      ? counselorNameCustom || session.user.name || "Guru BK"
      : "Guru BK Sekolah";
    const counselorRole = isCounselor
      ? resolveDocumentCreatorRole(primaryRole, allRoles, "dispensation")
      : null;

    const result = await createCounselingSession({
      studentId: resolvedStudentId,
      counselorId,
      counselorRole,
      tanggal,
      waktuMulai,
      waktuSelesai,
      kategori,
      jenisLayanan: isCounselor ? jenisLayanan : "Konseling Perorangan",
      tingkatKerahasiaan: isCounselor ? tingkatKerahasiaan : "Umum",
      pokokMasalah,
      pendekatanKonseling: isCounselor ? pendekatanKonseling : undefined,
      hasilKonseling: isCounselor ? hasilKonseling : undefined,
      tindakLanjut: isCounselor ? tindakLanjut : undefined,
      statusKasus: isCounselor ? statusKasus : "Dalam Pemantauan",
      createDispensation: isCounselor ? Boolean(createDispensation) : false,
    });

    // Catat ke riwayat aktivitas (audit trail)
    const [targetStudent] = await db
      .select({ namaLengkap: students.namaLengkap })
      .from(students)
      .where(eq(students.id, resolvedStudentId))
      .limit(1);

    const appRole = primaryRole.toLowerCase();
    const ipAddress =
      reqHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      reqHeaders.get("x-real-ip") ||
      "127.0.0.1";
    const resolvedConfidentiality = isCounselor
      ? tingkatKerahasiaan || "Umum"
      : "Umum";
    const rawStudentName = targetStudent?.namaLengkap || "Siswa";
    const auditStudentName = isPrivateCounselingSession({
      tingkatKerahasiaan: resolvedConfidentiality,
      kategori,
    })
      ? maskStudentName(rawStudentName)
      : rawStudentName;

    await logActivity({
      userId: session.user.id,
      userName: session.user.name || "Guru BK",
      userRole: appRole || "guru_bk",
      action: "CREATE",
      module: "KONSELING_BK",
      targetId: resolvedStudentId,
      targetName: auditStudentName,
      description: `Mencatat sesi konseling ${isCounselor ? jenisLayanan : "Konseling Perorangan"} (${kategori}) untuk siswa ${auditStudentName}`,
      details: {
        sessionId: result.session?.id,
        kategori,
        jenisLayanan,
        statusKasus,
        adaDispensasi: Boolean(result.dispensation),
      },
      ipAddress,
    });

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    console.error("Error creating counseling session:", error);
    return NextResponse.json(
      { error: "Gagal menyimpan data sesi konseling" },
      { status: 500 }
    );
  }
}
