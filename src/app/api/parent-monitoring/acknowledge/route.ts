import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import {
  attendance,
  parentAcknowledgements,
  studentReportNotes,
  students,
  studentViolations,
  warningLetters,
} from "@/db/schema";
import { and, eq, or } from "drizzle-orm";
import { getRequestAuth } from "@/lib/rbac-server";
import {
  parentAcknowledgePostSchema,
  parseJsonBody,
} from "@/lib/api-validation";
import { ensureParentAcknowledgementsTable } from "@/lib/parent-monitoring-db";
import { buildParentAttendanceAckKey } from "@/lib/parent-monitoring";

// POST /api/parent-monitoring/acknowledge — konfirmasi orang tua atas ketidakhadiran / pembinaan siswa
export async function POST(request: NextRequest) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (authCtx.primaryRole !== "SISWA") {
    return NextResponse.json(
      { error: "Konfirmasi ini hanya dapat dilakukan melalui akun Siswa dan Orang Tua." },
      { status: 403 }
    );
  }

  const parsed = await parseJsonBody(request, parentAcknowledgePostSchema);
  if (!parsed.success) return parsed.response;
  const { referenceType, referenceId, acknowledgedByName, catatanOrangTua } =
    parsed.data;

  try {
    await ensureParentAcknowledgementsTable();

    const username = (authCtx.session.user as Record<string, unknown>)
      ?.username as string | undefined;
    const conditions = [eq(students.userId, authCtx.userId)];
    if (username) {
      conditions.push(eq(students.nis, username));
    }

    const [student] = await db
      .select({ id: students.id })
      .from(students)
      .where(conditions.length > 1 ? or(...conditions) : conditions[0])
      .limit(1);

    if (!student) {
      return NextResponse.json(
        { error: "Profil siswa tidak ditemukan." },
        { status: 404 }
      );
    }

    // Verifikasi kepemilikan referensi (anti-IDOR) dan kanonikalisasi kunci referensi
    let owned = false;
    let canonicalRefId = referenceId;
    if (referenceType === "ABSENSI_ALFA") {
      const parts = referenceId.split("|");
      let row:
        | { id: string; periode: string; tanggal: string; mapel: string | null }
        | undefined;
      if (parts.length >= 3) {
        const [refPeriode, refTanggal, ...mapelParts] = parts;
        const refMapel = mapelParts.join("|");
        const [found] = await db
          .select({
            id: attendance.id,
            periode: attendance.periode,
            tanggal: attendance.tanggal,
            mapel: attendance.mapel,
          })
          .from(attendance)
          .where(
            and(
              eq(attendance.studentId, student.id),
              eq(attendance.periode, refPeriode),
              eq(attendance.tanggal, refTanggal),
              eq(attendance.mapel, refMapel),
              eq(attendance.status, "Alfa")
            )
          )
          .limit(1);
        row = found;
      } else {
        const [found] = await db
          .select({
            id: attendance.id,
            periode: attendance.periode,
            tanggal: attendance.tanggal,
            mapel: attendance.mapel,
          })
          .from(attendance)
          .where(
            and(
              eq(attendance.id, referenceId),
              eq(attendance.studentId, student.id),
              eq(attendance.status, "Alfa")
            )
          )
          .limit(1);
        row = found;
      }
      if (row) {
        owned = true;
        canonicalRefId = buildParentAttendanceAckKey(
          row.periode,
          row.tanggal,
          row.mapel
        );
      }
    } else if (referenceType === "PELANGGARAN") {
      const [row] = await db
        .select({ id: studentViolations.id })
        .from(studentViolations)
        .where(
          and(
            eq(studentViolations.id, referenceId),
            eq(studentViolations.studentId, student.id)
          )
        )
        .limit(1);
      owned = Boolean(row);
    } else if (referenceType === "SURAT_PERINGATAN") {
      const [row] = await db
        .select({ id: warningLetters.id })
        .from(warningLetters)
        .where(
          and(
            eq(warningLetters.id, referenceId),
            eq(warningLetters.studentId, student.id)
          )
        )
        .limit(1);
      owned = Boolean(row);
    } else if (referenceType === "CATATAN_WALI") {
      const [row] = await db
        .select({ id: studentReportNotes.id })
        .from(studentReportNotes)
        .where(
          and(
            eq(studentReportNotes.id, referenceId),
            eq(studentReportNotes.studentId, student.id),
            eq(studentReportNotes.statusRapor, "Diterbitkan")
          )
        )
        .limit(1);
      owned = Boolean(row);
    }

    if (!owned) {
      return NextResponse.json(
        { error: "Catatan yang akan dikonfirmasi tidak ditemukan pada akun siswa ini." },
        { status: 404 }
      );
    }

    const nowIso = new Date().toISOString();
    const trimmedName = acknowledgedByName.trim();
    const trimmedNote = catatanOrangTua?.trim() || null;

    const [saved] = await db
      .insert(parentAcknowledgements)
      .values({
        studentId: student.id,
        referenceType,
        referenceId: canonicalRefId,
        acknowledgedByName: trimmedName,
        catatanOrangTua: trimmedNote,
        acknowledgedAt: nowIso,
      })
      .onConflictDoUpdate({
        target: [
          parentAcknowledgements.studentId,
          parentAcknowledgements.referenceType,
          parentAcknowledgements.referenceId,
        ],
        set: {
          acknowledgedByName: trimmedName,
          catatanOrangTua: trimmedNote,
          acknowledgedAt: nowIso,
        },
      })
      .returning();

    return NextResponse.json({
      success: true,
      acknowledgement: saved,
    });
  } catch (error: unknown) {
    console.error("[POST /api/parent-monitoring/acknowledge] Error:", error);
    return NextResponse.json(
      { error: "Gagal menyimpan konfirmasi orang tua. Silakan coba lagi." },
      { status: 500 }
    );
  }
}
