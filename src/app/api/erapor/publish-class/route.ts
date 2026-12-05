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
    let skippedUnapprovedCount = 0;
    let alreadyPublishedCount = 0;

    for (const s of activeStudents) {
      const existing = existingNoteByStudent.get(s.id);
      const currentStatus = existing?.statusRapor || "Draf";

      if (targetStatus === "Diterbitkan") {
        // Hanya rapor yang sudah Disahkan Wali Kelas & memiliki nilai mapel yang boleh diterbitkan
        if (currentStatus === "Diterbitkan") {
          alreadyPublishedCount += 1;
          continue;
        }
        if (currentStatus !== "Disahkan") {
          skippedUnapprovedCount += 1;
          continue;
        }
        if (!studentsWithScores.has(s.id)) {
          skippedNoScoreCount += 1;
          continue;
        }
        if (existing) {
          existingIdsToUpdate.push(existing.id);
        }
        continue;
      }

      if (targetStatus === "Disahkan") {
        // Batalkan terbit: kembalikan hanya rapor Diterbitkan -> Disahkan (tanpa menyentuh Draf)
        if (currentStatus === "Diterbitkan" && existing) {
          existingIdsToUpdate.push(existing.id);
        }
        continue;
      }

      // targetStatus === "Draf": tarik kembali rapor yang sudah Disahkan/Diterbitkan ke Draf
      if (existing && currentStatus !== "Draf") {
        existingIdsToUpdate.push(existing.id);
      }
    }

    const updatedCount = existingIdsToUpdate.length + newNotesToInsert.length;

    if (targetStatus === "Diterbitkan" && updatedCount === 0) {
      const errorMsg =
        alreadyPublishedCount > 0 &&
        skippedUnapprovedCount === 0 &&
        skippedNoScoreCount === 0
          ? `Seluruh rapor yang sudah disahkan di ${scopeLabel} telah berstatus Diterbitkan.`
          : skippedUnapprovedCount > 0
            ? `Belum ada rapor berstatus Disahkan di ${scopeLabel} untuk diterbitkan (${skippedUnapprovedCount} siswa masih Draf dan wajib disahkan Wali Kelas terlebih dahulu).`
            : `Belum ada siswa di ${scopeLabel} yang siap diterbitkan (harus berstatus Disahkan dan memiliki nilai mapel).`;
      return NextResponse.json({ error: errorMsg }, { status: 400 });
    }

    if (targetStatus !== "Diterbitkan" && updatedCount === 0) {
      const errorMsg =
        targetStatus === "Disahkan"
          ? `Tidak ada rapor berstatus Diterbitkan di ${scopeLabel} untuk dibatalkan penerbitannya.`
          : `Seluruh rapor di ${scopeLabel} sudah berstatus Draf.`;
      return NextResponse.json({ error: errorMsg }, { status: 400 });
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

    const skipParts: string[] = [];
    if (skippedUnapprovedCount > 0) {
      skipParts.push(`${skippedUnapprovedCount} siswa masih Draf`);
    }
    if (skippedNoScoreCount > 0) {
      skipParts.push(`${skippedNoScoreCount} siswa belum ada nilai`);
    }

    await logActivity({
      userId: session.user.id,
      userName: session.user.name || "Wali Kelas",
      userRole: appRole || "guru",
      action: "UPDATE",
      module: "E_RAPOR",
      targetId: isAllScope ? "ALL" : kelas,
      targetName: scopeLabel,
      description: `Mengubah status E-Rapor ${scopeLabel} menjadi ${targetStatus} (${updatedCount} siswa diperbarui${skipParts.length > 0 ? `, dilewati: ${skipParts.join(", ")}` : ""})`,
      details: {
        kelas: isAllScope ? "ALL" : kelas,
        targetClasses: isAllScope ? targetClasses : [kelas],
        periode,
        targetStatus,
        updatedCount,
        skippedUnapprovedCount,
        skippedNoScoreCount,
        alreadyPublishedCount,
      },
      ipAddress,
    });

    const message =
      targetStatus === "Diterbitkan"
        ? skipParts.length > 0
          ? `${updatedCount} rapor ${scopeLabel} berhasil diterbitkan (${skipParts.join(", ")} dilewati).`
          : `${updatedCount} rapor ${scopeLabel} berhasil diterbitkan.`
        : targetStatus === "Disahkan"
          ? `Penerbitan ${updatedCount} rapor ${scopeLabel} dibatalkan dan dikembalikan ke status Disahkan.`
          : `Status rapor ${updatedCount} siswa ${scopeLabel} dikembalikan menjadi Draf.`;

    return NextResponse.json({
      success: true,
      updatedCount,
      skippedUnapprovedCount,
      skippedNoScoreCount,
      alreadyPublishedCount,
      message,
    });
  } catch (err: unknown) {
    const msg =
      err instanceof Error ? err.message : "Gagal memperbarui status rapor kelas";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
