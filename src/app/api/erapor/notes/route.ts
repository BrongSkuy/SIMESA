import { NextRequest, NextResponse } from "next/server";
import { parseJsonBody, eraporNotePostSchema } from "@/lib/api-validation";
import { db } from "@/db";
import { studentReportNotes, academicYears, students, spkScores } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { resolveEraporAccessForUser } from "@/lib/erapor-auth";
import {
  canAccessEraporClass,
  canTransitionEraporStatus,
  hasValidMapelScore,
  parseEkskulList,
  serializeEkskulList,
} from "@/lib/erapor-utils";
import { DEFAULT_PERIODE } from "@/lib/utils";
import { logActivity } from "@/lib/audit-server";

export const dynamic = "force-dynamic";

// GET /api/erapor/notes?studentId=...&periode=...
export async function GET(request: NextRequest) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const eraporAccess = await resolveEraporAccessForUser(session.user.id);
  if (!eraporAccess.canAccessManagement) {
    return NextResponse.json(
      { error: "Akses ditolak: Anda tidak berwenang melihat catatan E-Rapor" },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(request.url);
  const studentId = searchParams.get("studentId")?.trim();
  let periode = searchParams.get("periode")?.trim();

  if (!studentId) {
    return NextResponse.json(
      { error: "Parameter studentId wajib diisi" },
      { status: 400 }
    );
  }

  if (eraporAccess.scope === "homeroom") {
    const [targetStudent] = await db
      .select({ kelas: students.kelas })
      .from(students)
      .where(eq(students.id, studentId))
      .limit(1);

    if (
      targetStudent &&
      !canAccessEraporClass(eraporAccess, targetStudent.kelas)
    ) {
      return NextResponse.json(
        {
          error:
            "Akses ditolak: Anda hanya dapat melihat catatan siswa di kelas binaan Anda",
        },
        { status: 403 }
      );
    }
  }

  if (!periode) {
    const [activeYear] = await db
      .select()
      .from(academicYears)
      .where(eq(academicYears.isActive, true));
    periode = activeYear
      ? `${activeYear.tahunAjaran}-${activeYear.semester}`
      : DEFAULT_PERIODE;
  }

  try {
    const [notes] = await db
      .select()
      .from(studentReportNotes)
      .where(
        and(
          eq(studentReportNotes.studentId, studentId),
          eq(studentReportNotes.periode, periode)
        )
      );

    return NextResponse.json({
      data: notes
        ? {
            ...notes,
            ekskulList: parseEkskulList(notes),
          }
        : null,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Gagal memuat catatan rapor";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

// POST /api/erapor/notes — Simpan / update catatan wali kelas & ekskul
export async function POST(request: NextRequest) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const eraporAccess = await resolveEraporAccessForUser(session.user.id);
  if (!eraporAccess.canEditAndPublish) {
    return NextResponse.json(
      {
        error:
          "Akses ditolak: Hanya Wali Kelas binaan dan Administrator yang berwenang mengubah catatan atau status rapor",
      },
      { status: 403 }
    );
  }

  try {
    const parsed = await parseJsonBody(request, eraporNotePostSchema);
    if (!parsed.success) return parsed.response;
    const body = parsed.data;
    const studentId = body.studentId;
    let periode = body.periode;
    const catatanWaliKelas = body.catatanWaliKelas || null;
    const hasEkskulPayload =
      Array.isArray(body.ekskulList) ||
      body.ekskulNama !== undefined ||
      body.ekskulNilai !== undefined ||
      body.ekskulKeterangan !== undefined;

    const serializedEkskul = hasEkskulPayload
      ? Array.isArray(body.ekskulList)
        ? serializeEkskulList(body.ekskulList)
        : serializeEkskulList([
            {
              nama: body.ekskulNama || "",
              nilai: body.ekskulNilai || "",
              keterangan: body.ekskulKeterangan || "",
            },
          ])
      : null;
    const statusRapor = (body.statusRapor || "Draf") as "Draf" | "Disahkan" | "Diterbitkan";

    const [existingStudent] = await db
      .select({
        id: students.id,
        kelas: students.kelas,
        namaLengkap: students.namaLengkap,
      })
      .from(students)
      .where(eq(students.id, studentId));
    if (!existingStudent) {
      return NextResponse.json(
        { error: "Siswa tidak ditemukan" },
        { status: 404 }
      );
    }

    if (!canAccessEraporClass(eraporAccess, existingStudent.kelas)) {
      return NextResponse.json(
        {
          error: `Akses ditolak: Anda hanya berwenang mengelola rapor siswa di kelas binaan Anda`,
        },
        { status: 403 }
      );
    }

    if (!periode) {
      const [activeYear] = await db
        .select()
        .from(academicYears)
        .where(eq(academicYears.isActive, true));
      periode = activeYear
        ? `${activeYear.tahunAjaran}-${activeYear.semester}`
        : DEFAULT_PERIODE;
    }

    const existing = await db
      .select()
      .from(studentReportNotes)
      .where(
        and(
          eq(studentReportNotes.studentId, studentId),
          eq(studentReportNotes.periode, periode)
        )
      )
      .all();

    // Validasi alur berjenjang: Draf wajib Disahkan dulu sebelum Diterbitkan
    const currentStatus = existing[0]?.statusRapor || "Draf";
    const transition = canTransitionEraporStatus(currentStatus, statusRapor);
    if (!transition.allowed) {
      return NextResponse.json(
        {
          error:
            transition.reason ||
            "Rapor harus disahkan oleh Wali Kelas terlebih dahulu sebelum diterbitkan.",
        },
        { status: 400 }
      );
    }

    // Validasi: jangan izinkan menerbitkan rapor bila belum ada nilai mapel yang valid
    if (statusRapor === "Diterbitkan") {
      const studentScores = await db
        .select({
          mapel: spkScores.mapel,
          nilai: spkScores.nilai,
          details: spkScores.details,
        })
        .from(spkScores)
        .where(
          and(
            eq(spkScores.studentId, studentId),
            eq(spkScores.periode, periode)
          )
        )
        .all();

      const hasMapelScore = studentScores.some((s) => hasValidMapelScore(s));
      if (!hasMapelScore) {
        return NextResponse.json(
          {
            error:
              "Rapor belum dapat diterbitkan karena siswa belum memiliki nilai mata pelajaran pada periode ini.",
          },
          { status: 400 }
        );
      }
    }

    if (existing.length > 0) {
      await db
        .update(studentReportNotes)
        .set({
          catatanWaliKelas,
          ...(serializedEkskul
            ? {
                ekskulNama: serializedEkskul.ekskulNama,
                ekskulNilai: serializedEkskul.ekskulNilai,
                ekskulKeterangan: serializedEkskul.ekskulKeterangan,
              }
            : {}),
          statusRapor,
          updatedAt: new Date().toISOString(),
        })
        .where(
          and(
            eq(studentReportNotes.studentId, studentId),
            eq(studentReportNotes.periode, periode)
          )
        );
    } else {
      await db.insert(studentReportNotes).values({
        studentId,
        periode,
        catatanWaliKelas,
        ekskulNama: serializedEkskul?.ekskulNama ?? null,
        ekskulNilai: serializedEkskul?.ekskulNilai ?? null,
        ekskulKeterangan: serializedEkskul?.ekskulKeterangan ?? null,
        statusRapor,
        updatedAt: new Date().toISOString(),
      });
    }

    // Catat ke riwayat aktivitas (audit trail)
    const reqHeaders = await headers();
    const ipAddress =
      reqHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      reqHeaders.get("x-real-ip") ||
      "127.0.0.1";

    const userRecord = session.user as Record<string, unknown>;
    await logActivity({
      userId: session.user.id,
      userName: session.user.name || "Wali Kelas",
      userRole:
        (userRecord.appRole as string) ||
        (userRecord.role as string) ||
        "wali_kelas",
      action: "UPDATE",
      module: "E_RAPOR",
      targetId: studentId,
      targetName: existingStudent.namaLengkap || "Siswa",
      description: `Menyimpan catatan wali kelas dan status rapor (${statusRapor}) untuk siswa ${existingStudent.namaLengkap || "Siswa"} (Periode ${periode})`,
      details: {
        periode,
        statusRapor,
        ...(serializedEkskul
          ? {
              ekskulNama: serializedEkskul.ekskulNama,
              ekskulNilai: serializedEkskul.ekskulNilai,
              ekskulCount: serializedEkskul.normalizedList.length,
            }
          : {}),
      },
      ipAddress,
    });

    return NextResponse.json({
      success: true,
      message: hasEkskulPayload
        ? "Catatan wali kelas dan kegiatan ekstrakurikuler berhasil disimpan"
        : "Catatan dan status pengesahan rapor berhasil disimpan",
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Gagal menyimpan catatan rapor";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

