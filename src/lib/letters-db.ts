import { db } from "@/db";
import { sql } from "drizzle-orm";

let ensurePromise: Promise<void> | null = null;

/**
 * Memastikan tabel surat pernyataan (Buku Poin) dan laporan kunjungan rumah (BK)
 * tersedia secara idempoten di SQLite lokal maupun Turso produksi tanpa downtime.
 */
export async function ensureKesiswaanLettersTables(): Promise<void> {
  if (!ensurePromise) {
    ensurePromise = (async () => {
      await db.run(sql`
        CREATE TABLE IF NOT EXISTS student_statement_letters (
          id TEXT PRIMARY KEY,
          student_id TEXT NOT NULL,
          jenis_pernyataan TEXT NOT NULL,
          tanggal_surat TEXT NOT NULL,
          tempat_tanggal_lahir TEXT,
          tahun_pelajaran TEXT NOT NULL,
          wali_kelas_nama TEXT,
          diterbitkan_oleh TEXT NOT NULL,
          catatan TEXT,
          created_at INTEGER
        )
      `);
      await db.run(sql`
        CREATE INDEX IF NOT EXISTS statement_letters_student_idx
        ON student_statement_letters(student_id)
      `);
      await db.run(sql`
        CREATE INDEX IF NOT EXISTS statement_letters_jenis_idx
        ON student_statement_letters(jenis_pernyataan)
      `);

      await db.run(sql`
        CREATE TABLE IF NOT EXISTS home_visit_letters (
          id TEXT PRIMARY KEY,
          student_id TEXT NOT NULL,
          tanggal TEXT NOT NULL,
          nama_orang_tua TEXT,
          pekerjaan_orang_tua TEXT,
          alamat_rumah TEXT,
          telepon_orang_tua TEXT,
          tujuan_kunjungan TEXT,
          hasil_wawancara TEXT,
          kesimpulan TEXT,
          wali_kelas_nama TEXT,
          status_kunjungan TEXT NOT NULL DEFAULT 'Dijadwalkan',
          dibuat_oleh TEXT NOT NULL,
          created_at INTEGER
        )
      `);
      await db.run(sql`
        CREATE INDEX IF NOT EXISTS home_visit_letters_student_idx
        ON home_visit_letters(student_id)
      `);
      await db.run(sql`
        CREATE INDEX IF NOT EXISTS home_visit_letters_tanggal_idx
        ON home_visit_letters(tanggal)
      `);
      await db.run(sql`
        CREATE INDEX IF NOT EXISTS home_visit_letters_status_idx
        ON home_visit_letters(status_kunjungan)
      `);
    })().catch((err) => {
      ensurePromise = null;
      throw err;
    });
  }
  return ensurePromise;
}
