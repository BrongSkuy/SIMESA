import { db } from "@/db";
import { sql } from "drizzle-orm";

let ensurePromise: Promise<void> | null = null;

/**
 * Memastikan tabel master ekstrakurikuler dan tabel keanggotaan/penilaian siswa
 * per semester tersedia secara idempoten di SQLite lokal maupun Turso produksi
 * tanpa downtime.
 */
export async function ensureExtracurricularTables(): Promise<void> {
  if (!ensurePromise) {
    ensurePromise = (async () => {
      await db.run(sql`
        CREATE TABLE IF NOT EXISTS extracurriculars (
          id TEXT PRIMARY KEY,
          nama TEXT NOT NULL UNIQUE,
          kategori TEXT NOT NULL DEFAULT 'Kepemimpinan dan Sosial',
          deskripsi TEXT,
          jadwal TEXT,
          lokasi TEXT,
          pembina_user_id TEXT,
          pembina_nama TEXT,
          kuota INTEGER,
          is_open_registration INTEGER NOT NULL DEFAULT 1,
          is_active INTEGER NOT NULL DEFAULT 1,
          created_at INTEGER,
          updated_at INTEGER
        )
      `);
      await db.run(sql`
        CREATE INDEX IF NOT EXISTS extracurriculars_pembina_idx
        ON extracurriculars(pembina_user_id)
      `);
      await db.run(sql`
        CREATE INDEX IF NOT EXISTS extracurriculars_active_idx
        ON extracurriculars(is_active)
      `);

      await db.run(sql`
        CREATE TABLE IF NOT EXISTS extracurricular_enrollments (
          id TEXT PRIMARY KEY,
          extracurricular_id TEXT NOT NULL,
          student_id TEXT NOT NULL,
          periode TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'Menunggu',
          nilai_predikat TEXT,
          nilai_angka REAL,
          keterangan TEXT,
          disetujui_oleh TEXT,
          disetujui_at INTEGER,
          dinilai_oleh TEXT,
          dinilai_at INTEGER,
          created_at INTEGER,
          updated_at INTEGER
        )
      `);
      await db.run(sql`
        CREATE UNIQUE INDEX IF NOT EXISTS extracurricular_enrollments_unique_idx
        ON extracurricular_enrollments(extracurricular_id, student_id, periode)
      `);
      await db.run(sql`
        CREATE INDEX IF NOT EXISTS extracurricular_enrollments_ekskul_idx
        ON extracurricular_enrollments(extracurricular_id)
      `);
      await db.run(sql`
        CREATE INDEX IF NOT EXISTS extracurricular_enrollments_student_idx
        ON extracurricular_enrollments(student_id)
      `);
      await db.run(sql`
        CREATE INDEX IF NOT EXISTS extracurricular_enrollments_periode_idx
        ON extracurricular_enrollments(periode)
      `);
      await db.run(sql`
        CREATE INDEX IF NOT EXISTS extracurricular_enrollments_status_idx
        ON extracurricular_enrollments(status)
      `);
    })().catch((err) => {
      ensurePromise = null;
      throw err;
    });
  }
  return ensurePromise;
}
