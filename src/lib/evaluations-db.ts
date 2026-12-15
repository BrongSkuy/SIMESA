import { db } from "@/db";
import { teacherEvaluationQuestions } from "@/db/schema";
import { sql } from "drizzle-orm";
import { DEFAULT_EVALUATION_QUESTIONS } from "@/lib/evaluations";

let ensureEvaluationPromise: Promise<void> | null = null;

/**
 * Memastikan seluruh 4 tabel Feedback dan Evaluasi Guru (Fitur 11) beserta
 * indeks unik Zero-Link tersedia secara idempoten di SQLite lokal maupun Turso produksi.
 */
export async function ensureEvaluationTables(): Promise<void> {
  if (!ensureEvaluationPromise) {
    ensureEvaluationPromise = (async () => {
      await db.run(sql`
        CREATE TABLE IF NOT EXISTS teacher_evaluation_periods (
          id TEXT PRIMARY KEY,
          nama_periode TEXT NOT NULL,
          periode_akademik TEXT NOT NULL,
          tanggal_mulai TEXT NOT NULL,
          tanggal_selesai TEXT NOT NULL,
          deskripsi TEXT,
          is_active INTEGER NOT NULL DEFAULT 0,
          created_by TEXT NOT NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )
      `);
      await db.run(sql`
        CREATE INDEX IF NOT EXISTS eval_periods_active_idx
        ON teacher_evaluation_periods(is_active)
      `);
      await db.run(sql`
        CREATE INDEX IF NOT EXISTS eval_periods_periode_idx
        ON teacher_evaluation_periods(periode_akademik)
      `);
      await db.run(sql`
        CREATE INDEX IF NOT EXISTS eval_periods_dates_idx
        ON teacher_evaluation_periods(tanggal_mulai, tanggal_selesai)
      `);

      await db.run(sql`
        CREATE TABLE IF NOT EXISTS teacher_evaluation_questions (
          id TEXT PRIMARY KEY,
          urutan INTEGER NOT NULL,
          aspek TEXT NOT NULL,
          pertanyaan TEXT NOT NULL,
          is_active INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )
      `);
      await db.run(sql`
        CREATE INDEX IF NOT EXISTS eval_questions_urutan_idx
        ON teacher_evaluation_questions(urutan)
      `);
      await db.run(sql`
        CREATE INDEX IF NOT EXISTS eval_questions_active_idx
        ON teacher_evaluation_questions(is_active)
      `);
      await db.run(sql`
        CREATE INDEX IF NOT EXISTS eval_questions_aspek_idx
        ON teacher_evaluation_questions(aspek)
      `);

      await db.run(sql`
        CREATE TABLE IF NOT EXISTS teacher_evaluation_receipts (
          id TEXT PRIMARY KEY,
          evaluation_period_id TEXT NOT NULL,
          student_id TEXT NOT NULL,
          teacher_id TEXT NOT NULL,
          mapel TEXT NOT NULL,
          submitted_at TEXT NOT NULL
        )
      `);
      await db.run(sql`
        CREATE UNIQUE INDEX IF NOT EXISTS eval_receipts_unique_idx
        ON teacher_evaluation_receipts(evaluation_period_id, student_id, teacher_id, mapel)
      `);
      await db.run(sql`
        CREATE INDEX IF NOT EXISTS eval_receipts_period_student_idx
        ON teacher_evaluation_receipts(evaluation_period_id, student_id)
      `);
      await db.run(sql`
        CREATE INDEX IF NOT EXISTS eval_receipts_period_teacher_idx
        ON teacher_evaluation_receipts(evaluation_period_id, teacher_id)
      `);
      await db.run(sql`
        CREATE INDEX IF NOT EXISTS eval_receipts_student_idx
        ON teacher_evaluation_receipts(student_id)
      `);
      await db.run(sql`
        CREATE INDEX IF NOT EXISTS eval_receipts_teacher_idx
        ON teacher_evaluation_receipts(teacher_id)
      `);

      await db.run(sql`
        CREATE TABLE IF NOT EXISTS teacher_evaluation_responses (
          id TEXT PRIMARY KEY,
          evaluation_period_id TEXT NOT NULL,
          teacher_id TEXT NOT NULL,
          mapel TEXT NOT NULL,
          kelas TEXT NOT NULL,
          answers_json TEXT NOT NULL,
          rata_rata_skor REAL NOT NULL,
          saran_anonim TEXT,
          created_at TEXT NOT NULL
        )
      `);
      await db.run(sql`
        CREATE INDEX IF NOT EXISTS eval_responses_period_idx
        ON teacher_evaluation_responses(evaluation_period_id)
      `);
      await db.run(sql`
        CREATE INDEX IF NOT EXISTS eval_responses_period_teacher_idx
        ON teacher_evaluation_responses(evaluation_period_id, teacher_id)
      `);
      await db.run(sql`
        CREATE INDEX IF NOT EXISTS eval_responses_period_teacher_mapel_idx
        ON teacher_evaluation_responses(evaluation_period_id, teacher_id, mapel)
      `);
      await db.run(sql`
        CREATE INDEX IF NOT EXISTS eval_responses_period_teacher_kelas_idx
        ON teacher_evaluation_responses(evaluation_period_id, teacher_id, kelas)
      `);
    })().catch((err) => {
      ensureEvaluationPromise = null;
      throw err;
    });
  }

  return ensureEvaluationPromise;
}

/**
 * Memastikan 8 pertanyaan baku awal (2 pertanyaan seimbang per 4 aspek) tersedia
 * apabila bank pertanyaan masih kosong.
 */
export async function ensureDefaultEvaluationQuestions(): Promise<void> {
  await ensureEvaluationTables();
  const existing = await db
    .select({ id: teacherEvaluationQuestions.id })
    .from(teacherEvaluationQuestions)
    .limit(1)
    .all();

  if (existing.length > 0) return;

  const nowIso = new Date().toISOString();
  await db.insert(teacherEvaluationQuestions).values(
    DEFAULT_EVALUATION_QUESTIONS.map((q) => ({
      urutan: q.urutan,
      aspek: q.aspek,
      pertanyaan: q.pertanyaan,
      isActive: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    }))
  );
}
