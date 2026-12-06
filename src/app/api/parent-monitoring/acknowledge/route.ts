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

    // Verifikasi kepemilikan referensi (anti-IDOR)
    let owned = false;
    if (referenceType === "ABSENSI_ALFA") {
      const [row] = await db
        .select({ id: attendance.id })
        .from(attendance)
        .where(
          and(
            eq(attendance.id, referenceId),
            eq(attendance.studentId, student.id)
          )
        )
        .limit(1);
      owned = Boolean(row);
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
            eq(studentReportNotes.studentId, student.id)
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
    const [existing] = await db
      .select()
      .from(parentAcknowledgements)
      .where(
        and(
          eq(parentAcknowledgements.studentId, student.id),
          eq(parentAcknowledgements.referenceType, referenceType),
          eq(parentAcknowledgements.referenceId, referenceId)
        )
      )
      .limit(1);

    let saved;
    if (existing) {
      const [updated] = await db
        .update(parentAcknowledgements)
        .set({
          acknowledgedByName: acknowledgedByName.trim(),
          catatanOrangTua: catatanOrangTua?.trim() || null,
          acknowledgedAt: nowIso,
        })
        .where(eq(parentAcknowledgements.id, existing.id))
        .returning();
      saved = updated;
    } else {
      const [inserted] = await db
        .insert(parentAcknowledgements)
        .values({
          studentId: student.id,
          referenceType,
          referenceId,
          acknowledgedByName: acknowledgedByName.trim(),
          catatanOrangTua: catatanOrangTua?.trim() || null,
          acknowledgedAt: nowIso,
        })
        .returning();
      saved = inserted;
    }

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
