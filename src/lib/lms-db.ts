import { db } from "@/db";
import { sql } from "drizzle-orm";

let ensureLmsPromise: Promise<void> | null = null;

/**
 * Memastikan tabel Learning Management System (`lms_materials`, `lms_assignments`,
 * `lms_submissions`) beserta seluruh indeksnya tersedia secara idempoten di SQLite
 * lokal maupun Turso produksi.
 */
export async function ensureLmsTables(): Promise<void> {
  if (!ensureLmsPromise) {
    ensureLmsPromise = (async () => {
      await db.run(sql`
        CREATE TABLE IF NOT EXISTS lms_materials (
          id TEXT PRIMARY KEY,
          judul TEXT NOT NULL,
          deskripsi TEXT,
          mapel TEXT NOT NULL,
          kelas TEXT NOT NULL,
          periode TEXT NOT NULL,
          teacher_id TEXT,
          teacher_name TEXT NOT NULL,
          created_by_user_id TEXT NOT NULL,
          tipe_materi TEXT NOT NULL DEFAULT 'Dokumen',
          konten_teks TEXT,
          file_url TEXT,
          file_name TEXT,
          file_size INTEGER,
          storage_provider TEXT,
          video_url TEXT,
          is_published INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )
      `);
      await db.run(sql`
        CREATE INDEX IF NOT EXISTS lms_materials_scope_idx
        ON lms_materials(kelas, mapel, periode)
      `);
      await db.run(sql`
        CREATE INDEX IF NOT EXISTS lms_materials_teacher_idx
        ON lms_materials(teacher_id)
      `);
      await db.run(sql`
        CREATE INDEX IF NOT EXISTS lms_materials_published_idx
        ON lms_materials(is_published)
      `);
      await db.run(sql`
        CREATE INDEX IF NOT EXISTS lms_materials_created_idx
        ON lms_materials(created_at)
      `);

      await db.run(sql`
        CREATE TABLE IF NOT EXISTS lms_assignments (
          id TEXT PRIMARY KEY,
          judul TEXT NOT NULL,
          instruksi TEXT NOT NULL,
          mapel TEXT NOT NULL,
          kelas TEXT NOT NULL,
          periode TEXT NOT NULL,
          teacher_id TEXT,
          teacher_name TEXT NOT NULL,
          created_by_user_id TEXT NOT NULL,
          batas_waktu TEXT NOT NULL,
          izinkan_terlambat INTEGER NOT NULL DEFAULT 0,
          skor_maksimal INTEGER NOT NULL DEFAULT 100,
          lampiran_url TEXT,
          lampiran_nama TEXT,
          lampiran_size INTEGER,
          lampiran_storage_provider TEXT,
          status TEXT NOT NULL DEFAULT 'Aktif',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )
      `);
      await db.run(sql`
        CREATE INDEX IF NOT EXISTS lms_assignments_scope_idx
        ON lms_assignments(kelas, mapel, periode)
      `);
      await db.run(sql`
        CREATE INDEX IF NOT EXISTS lms_assignments_teacher_idx
        ON lms_assignments(teacher_id)
      `);
      await db.run(sql`
        CREATE INDEX IF NOT EXISTS lms_assignments_status_idx
        ON lms_assignments(status)
      `);
      await db.run(sql`
        CREATE INDEX IF NOT EXISTS lms_assignments_deadline_idx
        ON lms_assignments(batas_waktu)
      `);

      await db.run(sql`
        CREATE TABLE IF NOT EXISTS lms_submissions (
          id TEXT PRIMARY KEY,
          assignment_id TEXT NOT NULL,
          student_id TEXT NOT NULL,
          catatan_siswa TEXT,
          file_url TEXT,
          file_name TEXT,
          file_size INTEGER,
          storage_provider TEXT,
          tautan_jawaban TEXT,
          submitted_at TEXT NOT NULL,
          is_late INTEGER NOT NULL DEFAULT 0,
          nilai REAL,
          umpan_balik TEXT,
          status TEXT NOT NULL DEFAULT 'Dikumpulkan',
          graded_by TEXT,
          graded_by_user_id TEXT,
          graded_at TEXT,
          updated_at TEXT NOT NULL
        )
      `);
      await db.run(sql`
        CREATE UNIQUE INDEX IF NOT EXISTS lms_submissions_assignment_student_idx
        ON lms_submissions(assignment_id, student_id)
      `);
      await db.run(sql`
        CREATE INDEX IF NOT EXISTS lms_submissions_assignment_idx
        ON lms_submissions(assignment_id)
      `);
      await db.run(sql`
        CREATE INDEX IF NOT EXISTS lms_submissions_student_idx
        ON lms_submissions(student_id)
      `);
      await db.run(sql`
        CREATE INDEX IF NOT EXISTS lms_submissions_status_idx
        ON lms_submissions(status)
      `);
    })().catch((err) => {
      ensureLmsPromise = null;
      throw err;
    });
  }
  return ensureLmsPromise;
}
