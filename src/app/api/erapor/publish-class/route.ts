import { NextRequest, NextResponse } from "next/server";
import { parseJsonBody, eraporPublishClassSchema } from "@/lib/api-validation";
import { db } from "@/db";
import {
  academicYears,
  classes,
  spkScores,
  studentReportNotes,
  students,
} from "@/db/schema";
import { and, eq, inArray } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { headers } from "next/headers";
import { resolveEraporAccessForUser } from "@/lib/erapor-auth";
import { canAccessEraporClass, hasValidMapelScore } from "@/lib/erapor-utils";
import { DEFAULT_PERIODE } from "@/lib/utils";
import { logActivity } from "@/lib/audit-server";

export const dynamic = "force-dynamic";

// POST /api/erapor/publish-class — Ubah status penerbitan rapor satu kelas sekaligus
export async function POST(request: NextRequest) {
  const reqHeaders = await headers();
  const session = await auth.api.getSession({ headers: reqHeaders });
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const appRole = (session.user as Record<string, unknown>)?.appRole as
    | string
    | undefined;
  const eraporAccess = await resolveEraporAccessForUser(session.user.id);
  if (!eraporAccess.canEditAndPublish) {
    return NextResponse.json(
      {
        error:
          "Akses ditolak: Hanya Wali Kelas binaan dan Administrator yang berwenang menerbitkan atau mengubah status rapor kelas",
      },
      { status: 403 }
    );
  }

  try {
    const parsed = await parseJsonBody(request, eraporPublishClassSchema);
    if (!parsed.success) return parsed.response;
    const { kelas, targetStatus } = parsed.data;
    const isAllScope = kelas.trim().toUpperCase() === "ALL";

    let targetClasses: string[] = [];
    if (isAllScope) {
      if (eraporAccess.scope === "all") {
        targetClasses = (
          await db.select({ namaKelas: classes.namaKelas }).from(classes).all()
        ).map((c) => c.namaKelas);
      } else if (
        eraporAccess.scope === "homeroom" &&
        eraporAccess.allowedClasses.length > 0
      ) {
        targetClasses = eraporAccess.allowedClasses;
      } else {
        return NextResponse.json(
          {
            error:
              "Akses ditolak: Anda tidak berwenang menerbitkan rapor untuk seluruh kelas",
          },
          { status: 403 }
        );
      }

      if (targetClasses.length === 0) {
        return NextResponse.json(
          { error: "Belum ada kelas terdaftar untuk diterbitkan" },
          { status: 404 }
        );
      }
    } else if (!canAccessEraporClass(eraporAccess, kelas)) {
      return NextResponse.json(
        {
          error: `Akses ditolak: Anda hanya berwenang menerbitkan rapor untuk kelas binaan Anda`,
        },
        { status: 403 }
      );
    }

    const scopeLabel = isAllScope
      ? eraporAccess.scope === "all"
        ? `Seluruh Kelas (${targetClasses.length} kelas)`
        : `${targetClasses.length} Kelas Binaan`
      : `Kelas ${kelas}`;

    let periode = parsed.data.periode || "";

    if (!periode) {
      const [activeYear] = await db
        .select()
        .from(academicYears)
        .where(eq(academicYears.isActive, true));
      periode = activeYear
        ? `${activeYear.tahunAjaran}-${activeYear.semester}`
        : DEFAULT_PERIODE;
    }

    const activeStudents = await db
      .select({ id: students.id, namaLengkap: students.namaLengkap })
      .from(students)
      .where(
        isAllScope
          ? and(
              inArray(students.kelas, targetClasses),
              eq(students.status, "aktif")
            )
          : and(eq(students.kelas, kelas), eq(students.status, "aktif"))
      )
      .all();

    if (activeStudents.length === 0) {
      return NextResponse.json(
        { error: `Tidak ada siswa aktif di ${scopeLabel}` },
        { status: 404 }
      );
    }

    const studentIds = activeStudents.map((s) => s.id);

    const [existingNotes, classScores] = await Promise.all([
      db
        .select()
        .from(studentReportNotes)
        .where(
          and(
            inArray(studentReportNotes.studentId, studentIds),
            eq(studentReportNotes.periode, periode)
          )
        )
        .all(),
      db
        .select({
          studentId: spkScores.studentId,
          mapel: spkScores.mapel,
          nilai: spkScores.nilai,
          details: spkScores.details,
        })
        .from(spkScores)
        .where(
          and(
            inArray(spkScores.studentId, studentIds),
            eq(spkScores.periode, periode)
          )
        )
        .all(),
    ]);

    const studentsWithScores = new Set<string>();
    classScores.forEach((sc) => {
      if (hasValidMapelScore(sc)) {
        studentsWithScores.add(sc.studentId);
      }
    });

    const existingNoteByStudent = new Map(
      existingNotes.map((n) => [n.studentId, n])
    );

    const now = new Date().toISOString();
    const existingIdsToUpdate: string[] = [];
    const newNotesToInsert: Array<{
      studentId: string;
      periode: string;
      statusRapor: typeof targetStatus;
      updatedAt: string;
    }> = [];
    let skippedNoScoreCount = 0;

    for (const s of activeStudents) {
      if (targetStatus === "Diterbitkan" && !studentsWithScores.has(s.id)) {
        skippedNoScoreCount += 1;
        continue;
      }

      const existing = existingNoteByStudent.get(s.id);
      if (existing) {
        existingIdsToUpdate.push(existing.id);
      } else {
        newNotesToInsert.push({
          studentId: s.id,
          periode,
          statusRapor: targetStatus,
          updatedAt: now,
        });
      }
    }

    const updatedCount = existingIdsToUpdate.length + newNotesToInsert.length;

    if (targetStatus === "Diterbitkan" && updatedCount === 0) {
      return NextResponse.json(
        {
          error: `Belum ada siswa di ${scopeLabel} yang memiliki nilai mata pelajaran untuk diterbitkan.`,
        },
        { status: 400 }
      );
    }

    if (existingIdsToUpdate.length > 0) {
      await db
        .update(studentReportNotes)
        .set({
          statusRapor: targetStatus,
          updatedAt: now,
        })
        .where(inArray(studentReportNotes.id, existingIdsToUpdate));
    }

    if (newNotesToInsert.length > 0) {
      await db.insert(studentReportNotes).values(newNotesToInsert);
    }

    const ipAddress =
      reqHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      reqHeaders.get("x-real-ip") ||
      "127.0.0.1";

    await logActivity({
      userId: session.user.id,
      userName: session.user.name || "Wali Kelas",
      userRole: appRole || "guru",
      action: "UPDATE",
      module: "E_RAPOR",
      targetId: isAllScope ? "ALL" : kelas,
      targetName: scopeLabel,
      description: `Mengubah status E-Rapor ${scopeLabel} menjadi ${targetStatus} (${updatedCount} siswa diperbarui${skippedNoScoreCount > 0 ? `, ${skippedNoScoreCount} siswa dilewati karena belum ada nilai` : ""})`,
      details: {
        kelas: isAllScope ? "ALL" : kelas,
        targetClasses: isAllScope ? targetClasses : [kelas],
        periode,
        targetStatus,
        updatedCount,
        skippedNoScoreCount,
      },
      ipAddress,
    });

    const message =
      targetStatus === "Diterbitkan"
        ? skippedNoScoreCount > 0
          ? `${updatedCount} rapor ${scopeLabel} diterbitkan (${skippedNoScoreCount} siswa dilewati karena belum ada nilai).`
          : `${updatedCount} rapor ${scopeLabel} berhasil diterbitkan.`
        : `Status rapor ${updatedCount} siswa ${scopeLabel} diubah menjadi ${targetStatus}.`;

    return NextResponse.json({
      success: true,
      updatedCount,
      skippedNoScoreCount,
      message,
    });
  } catch (err: unknown) {
    const msg =
      err instanceof Error ? err.message : "Gagal memperbarui status rapor kelas";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
