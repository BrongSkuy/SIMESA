import { NextRequest, NextResponse } from "next/server";
import { parseJsonBody, classUpdateSchema } from "@/lib/api-validation";
import { db } from "@/db";
import {
  classes,
  students,
  subjects,
  teachers,
  spkGradingCategories,
  spkResults,
  lmsMaterials,
  lmsAssignments,
  teacherEvaluationResponses,
} from "@/db/schema";
import { userRoles } from "@/db/auth-schema";
import { and, eq, sql } from "drizzle-orm";
import { parseRoleMetadata } from "@/lib/rbac";
import { getRequestAuth } from "@/lib/rbac-server";
import { ensureLmsTables } from "@/lib/lms-db";
import { ensureEvaluationTables } from "@/lib/evaluations-db";

// PUT /api/classes/[id] — update class and cascade rename across related tables
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canEditMasterData) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;
  const parsed = await parseJsonBody(request, classUpdateSchema);
  if (!parsed.success) return parsed.response;
  const body = parsed.data;
  const { namaKelas, tingkat } = body;

  try {
    await Promise.all([ensureLmsTables(), ensureEvaluationTables()]);
    const updated = await db.transaction(async (tx) => {
      const [oldClass] = await tx
        .select()
        .from(classes)
        .where(eq(classes.id, id))
        .all();

      if (!oldClass) {
        throw new Error("NOT_FOUND");
      }

      if (oldClass.namaKelas.toLowerCase() !== namaKelas.toLowerCase()) {
        const allClasses = await tx.select().from(classes).all();
        const duplicate = allClasses.find(
          (c) =>
            c.id !== id &&
            c.namaKelas.toLowerCase().trim() === namaKelas.toLowerCase()
        );
        if (duplicate) {
          throw new Error("DUPLICATE_CLASS");
        }
      }

      const [updatedRow] = await tx
        .update(classes)
        .set({
          namaKelas,
          tingkat,
          waliKelas: body.waliKelas || null,
        })
        .where(eq(classes.id, id))
        .returning();

      // Cascade class rename to students, subjects, spkGradingCategories, and spkResults
      if (oldClass.namaKelas !== namaKelas) {
        await tx
          .update(students)
          .set({ kelas: namaKelas })
          .where(eq(students.kelas, oldClass.namaKelas))
          .run();

        await tx
          .update(spkGradingCategories)
          .set({ kelas: namaKelas })
          .where(eq(spkGradingCategories.kelas, oldClass.namaKelas))
          .run();

        await tx
          .update(spkResults)
          .set({ kelas: namaKelas })
          .where(eq(spkResults.kelas, oldClass.namaKelas))
          .run();

        await tx
          .update(lmsMaterials)
          .set({ kelas: namaKelas })
          .where(eq(lmsMaterials.kelas, oldClass.namaKelas))
          .run();

        await tx
          .update(lmsAssignments)
          .set({ kelas: namaKelas })
          .where(eq(lmsAssignments.kelas, oldClass.namaKelas))
          .run();

        await tx
          .update(teacherEvaluationResponses)
          .set({ kelas: namaKelas })
          .where(eq(teacherEvaluationResponses.kelas, oldClass.namaKelas))
          .run();

        const allSubjects = await tx.select().from(subjects).all();
        for (const subj of allSubjects) {
          if (!subj.kelasDiampu) continue;
          const parts = subj.kelasDiampu
            .split(",")
            .map((k) => k.trim())
            .filter(Boolean);
          if (parts.includes(oldClass.namaKelas)) {
            const newParts = parts.map((k) =>
              k === oldClass.namaKelas ? namaKelas : k
            );
            await tx
              .update(subjects)
              .set({ kelasDiampu: newParts.join(", ") })
              .where(eq(subjects.id, subj.id))
              .run();
          }
        }

        const waliRoleRows = await tx
          .select()
          .from(userRoles)
          .where(eq(userRoles.role, "WALI_KELAS"))
          .all();
        for (const wr of waliRoleRows) {
          const meta = parseRoleMetadata(wr.metadata);
          if (meta.kelas === oldClass.namaKelas) {
            await tx
              .update(userRoles)
              .set({ metadata: JSON.stringify({ ...meta, kelas: namaKelas }) })
              .where(eq(userRoles.id, wr.id))
              .run();
          }
        }
      }

      // Sinkronkan peran WALI_KELAS di user_roles bila waliKelas berubah
      const oldWali = (oldClass.waliKelas || "").trim();
      const nextWali = (body.waliKelas || "").trim();
      if (oldWali.toLowerCase() !== nextWali.toLowerCase()) {
        const waliRows = await tx
          .select()
          .from(userRoles)
          .where(eq(userRoles.role, "WALI_KELAS"))
          .all();

        // Hapus penugasan WALI_KELAS lama untuk kelas ini
        for (const wr of waliRows) {
          const meta = parseRoleMetadata(wr.metadata);
          if (
            meta.kelas &&
            (meta.kelas === oldClass.namaKelas || meta.kelas === namaKelas)
          ) {
            await tx.delete(userRoles).where(eq(userRoles.id, wr.id)).run();
          }
        }

        // Tetapkan peran WALI_KELAS ke guru wali baru bila ada di tabel teachers
        if (nextWali) {
          const allTeachers = await tx.select().from(teachers).all();
          const matchedTeacher = allTeachers.find(
            (t) => t.namaLengkap.trim().toLowerCase() === nextWali.toLowerCase()
          );
          if (matchedTeacher?.userId) {
            const existingForUser = await tx
              .select()
              .from(userRoles)
              .where(
                and(
                  eq(userRoles.userId, matchedTeacher.userId),
                  eq(userRoles.role, "WALI_KELAS")
                )
              )
              .all();
            if (existingForUser.length > 0) {
              await tx
                .update(userRoles)
                .set({ metadata: JSON.stringify({ kelas: namaKelas }) })
                .where(eq(userRoles.id, existingForUser[0].id))
                .run();
            } else {
              await tx.insert(userRoles).values({
                userId: matchedTeacher.userId,
                role: "WALI_KELAS",
                metadata: JSON.stringify({ kelas: namaKelas }),
              });
            }
          }
        }
      }

      return updatedRow;
    });

    return NextResponse.json(updated);
  } catch (error: unknown) {
    if (error instanceof Error && error.message === "NOT_FOUND") {
      return NextResponse.json(
        { error: "Kelas tidak ditemukan" },
        { status: 404 }
      );
    }
    if (error instanceof Error && error.message === "DUPLICATE_CLASS") {
      return NextResponse.json(
        { error: `Kelas '${namaKelas}' sudah terdaftar` },
        { status: 400 }
      );
    }
    const message =
      error instanceof Error ? error.message : "Gagal mengupdate kelas";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

// DELETE /api/classes/[id] — delete class
export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authCtx = await getRequestAuth();
  if (!authCtx) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!authCtx.access.canEditMasterData) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;

  try {
    await Promise.all([ensureLmsTables(), ensureEvaluationTables()]);
    // Check if class exists and get its name
    const [classToDelete] = await db
      .select()
      .from(classes)
      .where(eq(classes.id, id));

    if (!classToDelete) {
      return NextResponse.json(
        { error: "Kelas tidak ditemukan" },
        { status: 404 }
      );
    }

    // Check for related students (prevent orphan data)
    const [studentCount] = await db
      .select({ count: sql<number>`count(*)` })
      .from(students)
      .where(eq(students.kelas, classToDelete.namaKelas));

    if (studentCount.count > 0) {
      return NextResponse.json(
        {
          error:
            "Tidak dapat menghapus kelas karena masih ada siswa yang terdaftar di kelas ini.",
        },
        { status: 400 }
      );
    }

    const [[lmsMatCount], [lmsAsgCount]] = await Promise.all([
      db
        .select({ count: sql<number>`count(*)` })
        .from(lmsMaterials)
        .where(eq(lmsMaterials.kelas, classToDelete.namaKelas)),
      db
        .select({ count: sql<number>`count(*)` })
        .from(lmsAssignments)
        .where(eq(lmsAssignments.kelas, classToDelete.namaKelas)),
    ]);

    if (Number(lmsMatCount?.count || 0) > 0 || Number(lmsAsgCount?.count || 0) > 0) {
      return NextResponse.json(
        {
          error:
            "Tidak dapat menghapus kelas karena masih memiliki materi atau tugas LMS aktif.",
        },
        { status: 400 }
      );
    }

    const [evalRespCount] = await db
      .select({ count: sql<number>`count(*)` })
      .from(teacherEvaluationResponses)
      .where(eq(teacherEvaluationResponses.kelas, classToDelete.namaKelas));

    if (Number(evalRespCount?.count || 0) > 0) {
      return NextResponse.json(
        {
          error:
            "Tidak dapat menghapus kelas karena masih memiliki riwayat evaluasi guru.",
        },
        { status: 400 }
      );
    }

    const deleted = await db.transaction(async (tx) => {
      // Bersihkan referensi kelas dari subjects.kelasDiampu
      const allSubjects = await tx.select().from(subjects).all();
      for (const subj of allSubjects) {
        if (!subj.kelasDiampu) continue;
        const parts = subj.kelasDiampu
          .split(",")
          .map((k) => k.trim())
          .filter(Boolean);
        if (parts.includes(classToDelete.namaKelas)) {
          const nextParts = parts.filter((k) => k !== classToDelete.namaKelas);
          await tx
            .update(subjects)
            .set({ kelasDiampu: nextParts.length > 0 ? nextParts.join(", ") : null })
            .where(eq(subjects.id, subj.id))
            .run();
        }
      }

      // Bersihkan peran WALI_KELAS pada user_roles untuk kelas yang dihapus
      const waliRoleRows = await tx
        .select()
        .from(userRoles)
        .where(eq(userRoles.role, "WALI_KELAS"))
        .all();
      for (const wr of waliRoleRows) {
        const meta = parseRoleMetadata(wr.metadata);
        if (meta.kelas === classToDelete.namaKelas) {
          await tx.delete(userRoles).where(eq(userRoles.id, wr.id)).run();
        }
      }

      await tx
        .delete(spkGradingCategories)
        .where(eq(spkGradingCategories.kelas, classToDelete.namaKelas));
      await tx
        .delete(spkResults)
        .where(eq(spkResults.kelas, classToDelete.namaKelas));

      const [row] = await tx
        .delete(classes)
        .where(eq(classes.id, id))
        .returning();
      return row;
    });

    if (!deleted) {
      return NextResponse.json(
        { error: "Kelas tidak ditemukan" },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true, deleted: deleted });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Gagal menghapus kelas";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
